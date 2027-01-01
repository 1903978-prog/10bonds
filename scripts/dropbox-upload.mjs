// Discontinued (owner rule, 29 Dec 2026): backups go only to OneDrive, folder "CLAUDE WEEKLY B-UP". This script uploads nothing.
// Kept so that an old command fails with a clear message. It never touched restoring: see docs/OPERATIONS.md > Backups.
console.error("Dropbox discontinued, backups go to OneDrive CLAUDE WEEKLY B-UP (central lm-op-model job). Nothing was uploaded.");
process.exit(1);
