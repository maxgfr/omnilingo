import type { KeyboardEvent } from "react";

/**
 * True for the Enter that submits a field. While a word is being composed
 * (Japanese, Chinese, Korean…), Enter only confirms that word; WebKit reports the
 * end of the composition first and leaves key code 229 as the only sign of it.
 */
export function isSubmitEnter(e: KeyboardEvent): boolean {
  return e.key === "Enter" && !e.nativeEvent.isComposing && e.nativeEvent.keyCode !== 229;
}
