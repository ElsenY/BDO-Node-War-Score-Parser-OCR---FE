import assert from "node:assert/strict";
import test from "node:test";
import {
  AUTHENTICATED_PARSER_PATH,
  ANONYMOUS_PARSER_PATH,
  getParserPath,
} from "../lib/parser-endpoint.ts";

test("routes guests to the public parser endpoint", () => {
  assert.equal(getParserPath(false), "/v1/parse");
  assert.equal(ANONYMOUS_PARSER_PATH, "/v1/parse");
});

test("routes authenticated users to the node-wars endpoint", () => {
  assert.equal(getParserPath(true), "/v1/node-wars");
  assert.equal(AUTHENTICATED_PARSER_PATH, "/v1/node-wars");
});
