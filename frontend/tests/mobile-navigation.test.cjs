const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const postcss = require("postcss");

const cssPath = path.join(__dirname, "..", "app", "globals.css");
const stylesheet = postcss.parse(fs.readFileSync(cssPath, "utf8"));

test("mobile navigation keeps every tab in a non-scrolling two-column layout", () => {
  const mobileRules = stylesheet.nodes.find(
    (node) =>
      node.type === "atrule" &&
      node.name === "media" &&
      node.params === "(max-width: 639px)",
  );
  assert.ok(mobileRules, "mobile breakpoint exists");

  const sidebar = mobileRules.nodes.find(
    (node) => node.type === "rule" && node.selector === ".sidebar",
  );
  const nav = mobileRules.nodes.find(
    (node) => node.type === "rule" && node.selector === ".sidebar > nav",
  );
  const button = mobileRules.nodes.find(
    (node) => node.type === "rule" && node.selector === ".nav-btn",
  );
  assert.ok(sidebar, "mobile sidebar rule exists");
  assert.ok(nav, "mobile navigation rule exists");
  assert.ok(button, "mobile navigation button rule exists");

  const declaration = (rule, property) =>
    rule.nodes.find(
      (node) => node.type === "decl" && node.prop === property,
    )?.value;

  assert.equal(declaration(nav, "display"), "grid");
  assert.equal(
    declaration(nav, "grid-template-columns"),
    "repeat(2, minmax(0, 1fr))",
  );
  assert.equal(declaration(sidebar, "overflow"), "visible");
  assert.equal(declaration(button, "width"), "100%");
  assert.equal(declaration(button, "white-space"), "nowrap");
});
