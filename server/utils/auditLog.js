import fs from 'fs/promises';
import path from 'path';

function getAuditPath() {
  const configured = process.env.AUDIT_LOG_PATH || './logs/audit.log';
  return path.isAbsolute(configured) ? configured : path.resolve(process.cwd(), configured);
}

export async function auditLog({ officerEmail = 'unknown', action }) {
  const line = JSON.stringify({
    officerEmail,
    action,
    timestamp: new Date().toISOString()
  });

  const auditPath = getAuditPath();
  await fs.mkdir(path.dirname(auditPath), { recursive: true });
  await fs.appendFile(auditPath, `${line}\n`, 'utf8');
}
