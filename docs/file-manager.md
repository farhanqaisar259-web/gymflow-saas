# File manager and documents

Migration 015 adds tenant-scoped folders, document metadata and business-record attachments. File bytes are stored outside frontend public directories under `FILE_STORAGE_ROOT` (default `server/storage`); only opaque SHA-256-derived storage keys are used on disk. API responses never expose physical paths or storage keys.

Uploads use an authenticated JSON Base64 endpoint with a configurable `FILE_MAX_BYTES` limit (default 5 MiB). PDF, PNG, JPEG, TXT and CSV are supported. Signature checks are applied to binary formats; executable and unknown formats are rejected. Original names must be basename-only and cannot contain traversal or control characters. Downloads are authorization checked, forced as attachments and verified against the stored SHA-256 digest.

Folders and documents are scoped by organization. Files can be renamed/moved, soft-deleted and restored. Attachments currently support employees, members, vendors, purchase orders and purchase bills. Sensitive documents require `files.sensitive` in addition to `files.read`.

Local storage must be included in encrypted backup and restore procedures together with MySQL metadata. Deployment operators must make the storage directory writable by only the application account. Malware scanning is not implemented; environments requiring it must quarantine and scan uploads before enabling general user uploads.

Current limitations: folder move/rename/trash APIs and bulk actions are not exposed and no malware scanner is bundled. Attached-file downloads require both file permission and the relevant employee, member, vendor, or purchasing read permission.
