import assert from "node:assert/strict";
import test from "node:test";
import { assess, plausible } from "./intent.ts";
test("distinguish requests, first-person launches and pitches", () => {
  for (const [post, expected] of [
    [
      "Can anyone recommend a full-stack developer for our booking app?",
      "request",
    ],
    ["I need a Squarespace website for my bakery.", "request"],
    ["I'm starting a company selling candles in Berlin.", "launch"],
    ["I build websites for startups. Hire me!", undefined],
    ["Need a website? I can help.", undefined],
    [
      "When I started a business in 1994, we did everything ourselves.",
      undefined,
    ],
    [
      "You do not need a physical shop, an expensive website or thousands of followers.",
      undefined,
    ],
    ["We have set up shop at the corner of Main and Fourth!", undefined],
    ["I opened an ACGGoods online store!", undefined],
    ["I don't need a website.", undefined],
  ]) {
    assert.equal(assess(post)?.kind, expected, post);
    if (expected)
      assert.ok(plausible(post) && post.includes(assess(post).evidence));
  }
});
