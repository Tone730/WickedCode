# Remote MCP endpoint security

Wicked Code validates remote MCP URLs before a connector attempts network access.

## Implemented preflight

- HTTPS required for remote endpoints.
- Plain HTTP allowed only for explicitly enabled loopback development: localhost, 127.0.0.1, or ::1.
- Reject URL-embedded credentials and fragments.
- Reject private/reserved IP literals, local/reserved hostnames, and cloud metadata hostnames.
- Require a non-empty DNS result and reject it if any resolved address is private, reserved, or unclassified.

## Host adapter requirements

URL validation alone is not sufficient to prevent SSRF or DNS rebinding. The actual connector host must:

1. Resolve the hostname immediately before connecting with a vetted IP-address library.
2. Classify every A/AAAA result; reject the entire result set if any answer is private, reserved, link-local, loopback, multicast, or otherwise non-public.
3. Pin the validated address for the connection while preserving TLS hostname/SNI validation.
4. Disable automatic redirects or validate every redirect destination and its DNS answers again.
5. Apply the same checks to OAuth discovery, token, authorization, and metadata URLs.
6. Never forward one service's bearer token to another service. Bind OAuth tokens to their intended audience/resource and use PKCE, exact redirect matching, state validation, short-lived tokens, and secure secret storage.
7. Present the MCP server identity, requested operation, and permission scope before a sensitive action. Never request passwords or API keys through ordinary MCP form elicitation.

The pure runtime helpers do not make network requests, resolve DNS, store tokens, or connect to servers. Production connector integration must implement the host requirements above before enabling remote MCP connections.

## References

- [MCP Security Best Practices](https://modelcontextprotocol.org/docs/2026-07-28/tutorials/security/security_best_practices)
- [MCP Authorization Security Considerations](https://modelcontextprotocol.org/specification/2026-07-28/basic/authorization/security-considerations)
- [MCP Elicitation](https://modelcontextprotocol.org/specification/2026-07-28/client/elicitation)
