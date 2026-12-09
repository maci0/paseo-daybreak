import { expect, test } from "bun:test";
import { isDaybreakUnsupported } from "../shared/daybreak";

test("recognizes compatibility errors only after Daybreak on the same line", () => {
  for (const [text, unsupported] of [
    ["Daybreak is not supported", true],
    ["daybreak then DAYBREAK could not be confirmed", true],
    ["not compatible with daybreak", false],
    ["daybreak\nunsupported", false],
    ["daybreak\n daybreak does not support this", true],
    ["daybreak\rnot supported", true],
    ["daybreak ".repeat(2000), false],
  ]) {
    expect(isDaybreakUnsupported(text)).toBe(unsupported);
  }
});
