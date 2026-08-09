export const ANONYMOUS_PARSER_PATH = "/v1/parse";
export const AUTHENTICATED_PARSER_PATH = "/v1/node-wars";

export function getParserPath(authenticated: boolean) {
  return authenticated ? AUTHENTICATED_PARSER_PATH : ANONYMOUS_PARSER_PATH;
}
