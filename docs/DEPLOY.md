# Live server

- Address: https://dineeasy.xyz (www and the old hstgr address redirect to it; DNS at GoDaddy)
- Code: `/var/www/dineeasy` (clone of the GitHub repo)
- Backend: systemd service `dineeasy`, port 8010, one worker only (live updates are kept in memory)
- Database: Docker container `dineeasy-mongo`, 127.0.0.1:27018
- Settings and secrets: `/etc/dineeasy/` (never commit these)
- Photos: `/var/lib/dineeasy/uploads`
- nginx: `sites-available/dineeasy`, `conf.d/dineeasy-map.conf`
- Backups: `/usr/local/sbin/dineeasy-backup`, daily 02:30, `/var/backups/dineeasy`, 14 days

## Update after pushing to GitHub

    cd /var/www/dineeasy && git pull
    backend/.venv/bin/pip install -q -r backend/requirements.txt
    cd frontend && npm ci && npm run build
    systemctl restart dineeasy

Other apps on this server (PM2: emi-backend, ai-job-applier) are separate. Don't touch them.
