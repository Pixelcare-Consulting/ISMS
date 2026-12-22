-- Serials recounted in a P-Count session. Fills ACTION on the variance sheet.
-- Kept on the session, not the line: recounting a surplus unit deletes its line.
-- Before this, recounts were only in audit_logs, which the archive job empties.
ALTER TABLE "stock_count_sessions"
  ADD COLUMN IF NOT EXISTS "recounted_serial_nos" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- Recounts still in the audit log. The serial comes from the recount entry, else the
-- line, else the scan entry of a surplus line that was deleted by its recount.
UPDATE "stock_count_sessions" AS s
SET "recounted_serial_nos" = found."serials"
FROM (
  SELECT
    recount."tenant_id",
    recount."metadata"->>'sessionId' AS "session_id",
    ARRAY_AGG(DISTINCT COALESCE(recount."metadata"->>'serialNo', sn."serial_no", scan."serial_no")) AS "serials"
  FROM "audit_logs" AS recount
  LEFT JOIN "stock_count_lines" AS line ON line."id" = recount."entity_id"
  LEFT JOIN "serial_numbers" AS sn ON sn."id" = line."serial_number_id"
  LEFT JOIN LATERAL (
    SELECT log."metadata"->>'serialNo' AS "serial_no"
    FROM "audit_logs" AS log
    WHERE log."tenant_id" = recount."tenant_id"
      AND log."entity_type" = 'StockCountLine'
      AND log."entity_id" = recount."entity_id"
      AND log."action" IN ('stock_count.surplus_scanned', 'stock_count.line_scanned')
    LIMIT 1
  ) AS scan ON TRUE
  WHERE recount."action" = 'stock_count.line_recount'
    AND COALESCE(recount."metadata"->>'serialNo', sn."serial_no", scan."serial_no") IS NOT NULL
  GROUP BY recount."tenant_id", recount."metadata"->>'sessionId'
) AS found
WHERE s."id" = found."session_id"
  AND s."tenant_id" = found."tenant_id"
  AND CARDINALITY(s."recounted_serial_nos") = 0;
