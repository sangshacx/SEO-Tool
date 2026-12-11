export function describeAddressEvidence(dns) {
  const items = dns?.data?.items ?? [];
  const address = ["A", "AAAA"].map((type) => items.find((item) => item.type === type));
  const records = address.flatMap((item) => item?.status === "ok" ? item.records ?? [] : [])
    .map((record) => record.data).filter(Boolean);
  const addresses = [...new Set(records)].join(", ");
  const complete = address.every((item) => item?.status === "ok");
  if (addresses) return {
    status: complete ? "addresses_found" : "partial_addresses",
    label: complete ? addresses : addresses + " · A/AAAA 证据不完整",
  };
  if (complete) return { status: "no_address_records", label: "解析完成，未返回 A/AAAA 记录" };
  if (address.every((item) => item?.status === "DNS 3")) {
    return { status: "nxdomain", label: "解析器返回 NXDOMAIN" };
  }
  if (!address.some((item) => item?.status === "ok" || item?.status === "DNS 3")) {
    return { status: "lookup_failed", label: "A/AAAA 查询失败或未取得" };
  }
  return { status: "inconclusive", label: "A/AAAA 证据不完整，无法判断" };
}
