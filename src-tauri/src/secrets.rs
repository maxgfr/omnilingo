//! Credentials at rest: PQBox AEAD with a device key in the OS credential manager.
//! The old plaintext column is read only to migrate, then cleared in the same
//! SQLite transaction as the encrypted record. No fallback to plaintext writes.
use pqbox::aead::{self, Algorithm};
use rand_core::UnwrapErr;
use rusqlite::{params, Connection, Transaction, TransactionBehavior};
use zeroize::Zeroizing;

const VERSION: u8 = 1;
const LABEL: &[u8] = b"omnilingo/v1/ai-api-key\0";
const SERVICE: &str = "com.omnilingo.app.pqbox";
type Key = Zeroizing<Vec<u8>>;

fn rng() -> UnwrapErr<getrandom::SysRng> {
    UnwrapErr(getrandom::SysRng)
}

fn aad(id: &str) -> Vec<u8> {
    [LABEL, &(id.len() as u32).to_be_bytes(), id.as_bytes()].concat()
}

fn device_key(id: &str, create: bool) -> Result<Key, String> {
    let entry = keyring::Entry::new(SERVICE, id).map_err(|_| "Credential manager unavailable")?;
    let key = match entry.get_secret() {
        Ok(value) => Zeroizing::new(value),
        Err(keyring::Error::NoEntry) if create => {
            let new_key = aead::generate_key(&mut rng());
            entry
                .set_secret(new_key.as_slice())
                .map_err(|_| "Could not store device key")?;
            Zeroizing::new(
                entry
                    .get_secret()
                    .map_err(|_| "Could not verify device key")?,
            )
        }
        _ => return Err("Credential manager is locked or the device key is missing".into()),
    };
    if key.len() != 32 {
        return Err("Invalid device key".into());
    }
    Ok(key)
}

fn encrypt(key: &[u8], id: &str, secret: &str) -> Result<Vec<u8>, String> {
    let ct = aead::encrypt(
        Algorithm::XChaCha20Poly1305,
        key,
        secret.as_bytes(),
        &aad(id),
        &mut rng(),
    )
    .map_err(|_| "Could not seal credential")?;
    Ok([&[VERSION], ct.as_slice()].concat())
}

fn decrypt(key: &[u8], id: &str, blob: &[u8]) -> Result<String, String> {
    if blob.first() != Some(&VERSION) {
        return Err("Unsupported credential format".into());
    }
    let plain =
        aead::decrypt(key, &blob[1..], &aad(id)).map_err(|_| "Could not open saved credential")?;
    String::from_utf8(plain.to_vec()).map_err(|_| "Invalid credential encoding".into())
}

fn record(tx: &Connection) -> Result<(String, Option<Vec<u8>>, String), String> {
    tx.query_row(
        "SELECT COALESCE(ai_api_key,''), ai_api_key_pqbox, ai_secret_id FROM settings WHERE id=1",
        [],
        |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
    )
    .map_err(|_| "Failed to read saved credential".into())
}

fn ensure_id(tx: &Connection, current: String) -> Result<String, String> {
    if !current.is_empty() {
        return Ok(current);
    }
    tx.execute("UPDATE settings SET ai_secret_id = lower(hex(randomblob(16))) WHERE id=1 AND ai_secret_id=''", [])
        .map_err(|_| "Could not initialize credential identity")?;
    tx.query_row("SELECT ai_secret_id FROM settings WHERE id=1", [], |r| {
        r.get(0)
    })
    .map_err(|_| "Could not read credential identity".into())
}

fn read_with(
    db: &Connection,
    get_key: impl Fn(&str, bool) -> Result<Key, String>,
) -> Result<String, String> {
    let tx = Transaction::new_unchecked(db, TransactionBehavior::Immediate)
        .map_err(|_| "Credential store unavailable")?;
    let (legacy, sealed, id) = record(&tx)?;
    if let Some(blob) = sealed {
        let key = get_key(&id, false)?;
        return decrypt(key.as_slice(), &id, &blob);
    }
    if legacy.is_empty() {
        return Ok(legacy);
    }
    let id = ensure_id(&tx, id)?;
    let key = get_key(&id, true)?;
    let sealed = encrypt(key.as_slice(), &id, &legacy)?;
    tx.execute(
        "UPDATE settings SET ai_api_key_pqbox=?1, ai_api_key='' WHERE id=1",
        [sealed],
    )
    .map_err(|_| "Could not migrate credential")?;
    tx.commit()
        .map_err(|_| "Could not commit credential migration")?;
    // Best effort: remove old WAL pages. Previously exported backups still need rotation.
    let _ = db.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");
    Ok(legacy)
}

pub fn read_ai_key(db: &Connection) -> Result<String, String> {
    read_with(db, device_key)
}

pub fn save_ai_key(
    db: &Connection,
    provider: &str,
    model: &str,
    secret: &str,
) -> Result<(), String> {
    let tx = Transaction::new_unchecked(db, TransactionBehavior::Immediate)
        .map_err(|_| "Credential store unavailable")?;
    let (_, old, id) = record(&tx)?;
    let sealed = if secret.is_empty() {
        None
    } else {
        let id = ensure_id(&tx, id)?;
        // Do not silently generate a replacement key for an existing ciphertext.
        let key = device_key(&id, old.is_none())?;
        Some(encrypt(key.as_slice(), &id, secret)?)
    };
    tx.execute(
        "UPDATE settings SET ai_provider=?1, ai_model=?2, ai_api_key='', ai_api_key_pqbox=?3 WHERE id=1",
        params![provider, model, sealed],
    ).map_err(|_| "Could not save credential")?;
    tx.commit().map_err(|_| "Could not commit credential")?;
    let _ = db.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");
    Ok(())
}

/// The name of the device key in the credential manager, when there is one.
pub fn key_id(db: &Connection) -> Option<String> {
    record(db).ok().map(|(_, _, id)| id).filter(|id| !id.is_empty())
}

/// After the ciphertext is gone. The key alone opens nothing: a failure leaves no secret behind.
pub fn forget_device_key(id: Option<String>) {
    let Some(id) = id else { return };
    if let Err(e) = keyring::Entry::new(SERVICE, &id).and_then(|entry| entry.delete_credential()) {
        log::warn!("The device key stays in the credential manager: {}", e);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn fixture() -> Connection {
        let db = Connection::open_in_memory().unwrap();
        db.execute_batch("CREATE TABLE settings (id INTEGER PRIMARY KEY, ai_api_key TEXT, ai_api_key_pqbox BLOB, ai_secret_id TEXT NOT NULL DEFAULT ''); INSERT INTO settings(id, ai_api_key) VALUES (1,'dummy-example');").unwrap();
        db
    }

    #[test]
    fn migrates_and_reads_legacy_key() {
        let db = fixture();
        let key = |_: &str, _: bool| Ok(Zeroizing::new(vec![42; 32]));
        assert_eq!(read_with(&db, key).unwrap(), "dummy-example");
        let (old, encrypted, _) = record(&db).unwrap();
        assert!(old.is_empty());
        assert!(encrypted.unwrap().starts_with(&[1, b'P', b'Q', b'B']));
        assert_eq!(read_with(&db, key).unwrap(), "dummy-example");
    }

    #[test]
    fn keeps_original_when_keyring_unavailable() {
        let db = fixture();
        assert!(read_with(&db, |_, _| Err("unavailable".into())).is_err());
        assert_eq!(record(&db).unwrap().0, "dummy-example");
        assert!(record(&db).unwrap().1.is_none());
    }
}
