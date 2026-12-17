import { test } from "node:test";
import assert from "node:assert/strict";
import { countryList, countryName, flagUrl, inCountry, isCountryCode } from "./countries.ts";

test("UK nations are countries with their own flag and Danish name", () => {
  for (const [code, name] of [["GB-ENG", "England"], ["GB-SCT", "Skotland"], ["GB-WLS", "Wales"], ["GB-NIR", "Nordirland"]]) {
    assert.ok(isCountryCode(code), code);
    assert.equal(countryName(code), name);
    assert.ok(countryList().some((c) => c.code === code));
  }
  assert.equal(inCountry("GB-SCT"), "I Skotland");
  assert.equal(flagUrl("GB-WLS"), "https://flagcdn.com/gb-wls.svg");
});

test("isCountryCode: two-letter codes, nothing else", () => {
  assert.ok(isCountryCode("DK"));
  for (const bad of ["dk", "DNK", "GB-XXX", "constructor", "toString", "", null, 7]) assert.equal(isCountryCode(bad), false, String(bad));
});
