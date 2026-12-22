/**
 * viafrei-web#287: the signature a page puts on a fragment's query (`lib/fragment-token.ts`): what it covers, when it
 * expires, the two keys of a rotation, the keys' shape, and the start's rule (`test/server-entry-1332.test.ts` runs
 * the start itself).
 * Every key here is named in its test; none is built in and none is read from this process's environment.
 */
import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import {
  FRAGMENT_KEY_ENV, FRAGMENT_KEY_HEX, FRAGMENT_PREVIOUS_KEY_ENV, FRAGMENT_REFUSALS, FRAGMENT_TOKEN_LIFETIME_S, FRAGMENT_TOKEN_SKEW_S,
  fragmentExpiry, fragmentKeys, fragmentKeysFrom, requireFragmentKeys, signFragment, verifyFragment, type FragmentKeys,
} from "../src/lib/fragment-token.js";
import { readEnv } from "../src/lib/env.js";
import { SETTING_SPECS } from "../src/lib/settings.js";

const A = "0f".repeat(32);
const B = "a1".repeat(32);
const KEYS: FragmentKeys = { current: Buffer.from(A, "hex") };
const VALUES = ["de", "charging", "50.94130,6.95810", "TankE GmbH, Köln", "tanke-koeln", ""];
const NOW = Date.UTC(2026, 11, 22, 9, 0, 0);
const X = fragmentExpiry(NOW);
const SIG = signFragment(KEYS.current, "place-cards", VALUES, X);
const check = (o: Partial<Parameters<typeof verifyFragment>[0]> = {}) => verifyFragment({ keys: KEYS, scope: "place-cards", values: VALUES, expires: String(X), signature: SIG, nowMs: NOW, ...o });

describe("the signature", () => {
  it("is an HMAC-SHA-256 over the version, the scope, the expiry and the values, base64url", () => {
    expect(SIG).toMatch(/^[A-Za-z0-9_-]{43}$/u);
    expect(SIG).toBe(createHmac("sha256", Buffer.from(A, "hex")).update(JSON.stringify(["v1", "place-cards", X, ...VALUES])).digest("base64url"));
    expect(X).toBe(NOW / 1000 + FRAGMENT_TOKEN_LIFETIME_S);
    expect(check()).toBe("ok");
  });

  it("a changed value, a value moved into its neighbour, another scope or another expiry is not the signed one", () => {
    for (let i = 0; i < VALUES.length; i++) expect(check({ values: VALUES.map((v, j) => (j === i ? `${v}x` : v)) }), String(i)).toBe("signature");
    // the same characters split elsewhere
    expect(check({ values: ["de", "charging", "50.94130,6.95810", "TankE GmbH, Köln\",\"tanke-koeln", "", ""] })).toBe("signature");
    expect(check({ values: VALUES.slice(0, -1) })).toBe("signature");
    expect(check({ scope: "place-fuel" })).toBe("signature");
    expect(check({ expires: String(X + 1) })).toBe("signature");
    expect(check({ signature: `${SIG.slice(0, -1)}${SIG.endsWith("A") ? "B" : "A"}` })).toBe("signature");
  });

  it("a missing or misshapen expiry or signature is refused before any comparison", () => {
    expect(check({ expires: null, signature: null })).toBe("unsigned");
    for (const o of [{ expires: null }, { signature: null }, { expires: "" }, { expires: "1e9" }, { expires: "-1" }, { expires: "1".repeat(13) }, { signature: "" }, { signature: SIG.slice(1) }, { signature: `${SIG}A` }, { signature: `${SIG.slice(0, -1)}=` }]) {
      expect(check(o), JSON.stringify(o)).toBe("malformed");
    }
  });

  it("expires: good through the lifetime and the skew on either side, then refused; the bounds follow the settings named", () => {
    const at = (s: number, o: { lifetimeS?: number; skewS?: number } = {}) => check({ nowMs: NOW + s * 1000, ...o });
    expect(at(FRAGMENT_TOKEN_LIFETIME_S + FRAGMENT_TOKEN_SKEW_S)).toBe("ok");
    expect(at(FRAGMENT_TOKEN_LIFETIME_S + FRAGMENT_TOKEN_SKEW_S + 1)).toBe("expired");
    expect(at(-FRAGMENT_TOKEN_SKEW_S)).toBe("ok");
    expect(at(-FRAGMENT_TOKEN_SKEW_S - 1)).toBe("expired");
    expect(at(FRAGMENT_TOKEN_LIFETIME_S + 1, { skewS: 0 })).toBe("expired");
    expect(at(FRAGMENT_TOKEN_LIFETIME_S, { skewS: 0 })).toBe("ok");
    // a signature made under a longer lifetime, since shortened
    expect(at(0, { lifetimeS: 60 })).toBe("expired");
    expect([FRAGMENT_TOKEN_LIFETIME_S, FRAGMENT_TOKEN_SKEW_S]).toEqual([SETTING_SPECS.fragmentTokenLifetimeS.def, SETTING_SPECS.fragmentTokenSkewS.def]);
    expect([SETTING_SPECS.fragmentTokenLifetimeS.def, SETTING_SPECS.fragmentTokenSkewS.def]).toEqual([21_600, 60]);
  });

  it("the keys: a wrong key refuses, the previous key is accepted, no key refuses everything", () => {
    const other = Buffer.from(B, "hex");
    expect(check({ keys: { current: other } })).toBe("signature");
    expect(check({ keys: { current: other, previous: KEYS.current } })).toBe("ok");
    expect(check({ keys: { current: KEYS.current, previous: other } })).toBe("ok");
    expect(check({ keys: undefined })).toBe("no_key");
    expect(check({ keys: undefined, expires: null, signature: null })).toBe("no_key");
    // an expired signature of the previous key is still expired
    expect(check({ keys: { current: other, previous: KEYS.current }, nowMs: NOW + (FRAGMENT_TOKEN_LIFETIME_S + FRAGMENT_TOKEN_SKEW_S + 1) * 1000 })).toBe("expired");
    expect([...FRAGMENT_REFUSALS]).toEqual(["no_key", "unsigned", "malformed", "expired", "signature"]);
  });
});

describe("the keys from the environment", () => {
  it("64 hex characters each; unset is none; a previous key rides beside the current one", () => {
    expect(fragmentKeysFrom({})).toBeUndefined();
    expect(fragmentKeysFrom({ [FRAGMENT_KEY_ENV]: "  " })).toBeUndefined();
    expect(fragmentKeysFrom({ [FRAGMENT_KEY_ENV]: A })).toEqual({ current: Buffer.from(A, "hex") });
    expect(fragmentKeysFrom({ [FRAGMENT_KEY_ENV]: ` ${B.toUpperCase()} `, [FRAGMENT_PREVIOUS_KEY_ENV]: A })).toEqual({ current: Buffer.from(B, "hex"), previous: Buffer.from(A, "hex") });
    expect(FRAGMENT_KEY_HEX.source).toBe("^[0-9a-fA-F]{64}$");
  });

  it("a key of another shape, or a previous key alone, is refused naming the variable and never the value", () => {
    for (const bad of ["abc", A.slice(1), `${A}0`, `${A.slice(0, -1)}g`, "x".repeat(64)]) {
      for (const name of [FRAGMENT_KEY_ENV, FRAGMENT_PREVIOUS_KEY_ENV]) {
        let message = "";
        try {
          fragmentKeysFrom({ [FRAGMENT_KEY_ENV]: A, [name]: bad });
        } catch (e) {
          message = e instanceof Error ? e.message : String(e);
        }
        expect(message, `${name} ${String(bad.length)}`).toBe(`${name} must be exactly 64 hex characters`);
        // the settings' own reading refuses it too, before anything listens
        expect(() => readEnv({ [FRAGMENT_KEY_ENV]: A, [name]: bad })).toThrow(`${name} must be exactly 64 hex characters`);
      }
    }
    expect(() => fragmentKeysFrom({ [FRAGMENT_PREVIOUS_KEY_ENV]: A })).toThrow(/WEB_FRAGMENT_PREVIOUS_KEY is set without WEB_FRAGMENT_KEY/u);
  });

  it("the process's keys follow its environment at each call", () => {
    expect(fragmentKeys({})).toBeUndefined();
    expect(fragmentKeys({ [FRAGMENT_KEY_ENV]: A })?.current.toString("hex")).toBe(A);
    expect(fragmentKeys({ [FRAGMENT_KEY_ENV]: B, [FRAGMENT_PREVIOUS_KEY_ENV]: A })).toEqual({ current: Buffer.from(B, "hex"), previous: Buffer.from(A, "hex") });
    expect(fragmentKeys({})).toBeUndefined();
  });
});

describe("the start", () => {
  it("no key while the cards are left to the browser is refused; a key, or the switch off, is not", () => {
    expect(() => requireFragmentKeys({})).toThrow(/^WEB_FRAGMENT_KEY must be set .* while WEB_PLACE_CARDS_LATER is 1/u);
    expect(() => requireFragmentKeys({ WEB_PLACE_CARDS_LATER: "1" })).toThrow(/WEB_FRAGMENT_KEY must be set/u);
    expect(() => requireFragmentKeys({ [FRAGMENT_KEY_ENV]: A })).not.toThrow();
    expect(() => requireFragmentKeys({ WEB_PLACE_CARDS_LATER: "0" })).not.toThrow();
    expect(() => requireFragmentKeys({ WEB_PLACE_CARDS_LATER: "0", [FRAGMENT_KEY_ENV]: "nope" })).toThrow(/must be exactly 64 hex/u);
  });
});
