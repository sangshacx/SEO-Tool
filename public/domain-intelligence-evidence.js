import { encodeCsvRows } from "./v2-organic-keywords-export.js";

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

export function archiveEvidence(archive) {
  if (!archive?.ok) return { status: "lookup_failed", timestamp: null, label: "查询失败" };
  const { available, timestamp, source } = archive.data ?? {};
  if (!available) return { status: "not_found", timestamp: null, label: "未找到快照", source };
  const parts = typeof timestamp === "string" && /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(timestamp);
  if (parts) {
    const [, year, month, day, hours, minutes, seconds] = parts;
    const date = year + "-" + month + "-" + day;
    const iso = date + "T" + hours + ":" + minutes + ":" + seconds + ".000Z";
    const parsed = new Date(iso);
    if (Number.isFinite(parsed.getTime()) && parsed.toISOString() === iso) {
      return { status: "available", timestamp, label: date, source };
    }
  }
  return { status: "unknown_timestamp", timestamp: null, label: "快照时间未知", source };
}

export function domainIntelligenceCsv(results) {
  const headers = [
    "domain", "registration_utc", "age_days", "expiration_utc", "expires_in_days", "registrar",
    "last_changed", "dns_json", "archive_snapshot", "checked_at", "rdap_source", "rdap_error",
    "archive_error", "error", "dns_address_status", "dns_error", "archive_source", "archive_status",
  ];
  const rows = results.map(item => {
    const rdap = item.rdap?.data ?? {};
    const archive = archiveEvidence(item.archive);
    return [
      item.domain, rdap.registration, rdap.ageDays, rdap.expiration, rdap.expiresInDays, rdap.registrar,
      rdap.changed, JSON.stringify(item.dns?.data?.items ?? []), archive.timestamp, item.checkedAt,
      rdap.source, item.rdap?.error, item.archive?.error, item.error,
      describeAddressEvidence(item.dns).status, item.dns?.error, archive.source, archive.status,
    ];
  });
  return encodeCsvRows([headers, ...rows]);
}
