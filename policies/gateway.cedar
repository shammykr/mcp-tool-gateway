// Cedar denies by default: a call goes through only if a permit below matches
// and no forbid does. An agent id is the OAuth client id from its token.

// The support agent may use two specific tools, and only where they run in "us".
permit (
  principal == Agent::"support-agent",
  action == Action::"call_tool",
  resource
)
when {
  resource in [Tool::"query_orders", Tool::"get_shipping_quote"] &&
  resource.region == "us"
};

// The operations agent may use any tool, limited by the region rule below.
permit (
  principal == Agent::"ops-agent",
  action == Action::"call_tool",
  resource
);

// No agent may call a tool outside the regions listed in its token.
forbid (
  principal,
  action == Action::"call_tool",
  resource
)
unless { principal.regions.contains(resource.region) };
