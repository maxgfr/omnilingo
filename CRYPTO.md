# Cryptography

The AI credential is stored as a versioned PQBox XChaCha20-Poly1305 ciphertext
bound to the database's credential identity. The 256-bit data key is stored in
the OS credential manager (macOS Keychain, Windows Credential Manager, or Linux
Secret Service); no fallback to cleartext. Migration clears the old SQLite
column only in the transaction that commits the ciphertext. The UI no longer
persists the credential in localStorage; it preserves older UI state until a
backend migration succeeds.

The copy of the database kept before an update that removes data
(`omnilingo-before-update-*.db`) is written without the credential.

Previously exported SQLite databases or browser profiles may still contain the
old cleartext. Rotate credentials used in older versions. Only transport
protocols use platform TLS.
