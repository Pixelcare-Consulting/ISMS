-- Branch transfer: files the requester attaches on the create form.
CREATE TABLE "branch_transfer_attachments" (
  "id" TEXT NOT NULL,
  "transfer_id" TEXT NOT NULL,
  "file_name" TEXT NOT NULL,
  "storage_path" TEXT NOT NULL,
  "mime_type" TEXT NOT NULL,
  "size_bytes" INTEGER NOT NULL,
  "uploaded_by_id" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "branch_transfer_attachments_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "branch_transfer_attachments_transfer_id_idx" ON "branch_transfer_attachments"("transfer_id");

CREATE INDEX "branch_transfer_attachments_uploaded_by_id_idx" ON "branch_transfer_attachments"("uploaded_by_id");

ALTER TABLE "branch_transfer_attachments"
  ADD CONSTRAINT "branch_transfer_attachments_transfer_id_fkey"
  FOREIGN KEY ("transfer_id") REFERENCES "branch_transfers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "branch_transfer_attachments"
  ADD CONSTRAINT "branch_transfer_attachments_uploaded_by_id_fkey"
  FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
