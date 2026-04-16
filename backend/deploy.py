/**
 * UjianKu VPS Deployment Script
 * 
 * Uses Paramiko (SSH/SFTP) to deploy the backend to VPS.
 * Run: python3 deploy.py
 */

import paramiko
import os
import sys
import stat
import time
import json

# ─── Configuration ────────────────────────────────────────────────────────────

VPS_HOST = '47.128.235.65'
VPS_USER = 'ubuntu'
VPS_PORT = 22
PEM_KEY_PATH = os.path.join(os.path.dirname(__file__), '..', 'upload', 'hai.pem')

LOCAL_BACKEND_DIR = os.path.join(os.path.dirname(__file__))
REMOTE_BASE_DIR = '/home/ubuntu/ujianku'
REMOTE_BACKEND_DIR = f'{REMOTE_BASE_DIR}/backend'

# Firebase Service Account (from previous session)
FIREBASE_CONFIG = {
    'FIREBASE_PROJECT_ID': 'all-xl-xxl',
    'FIREBASE_CLIENT_EMAIL': 'firebase-adminsdk-fbsvc@all-xl-xxl.iam.gserviceaccount.com',
    # The private key will be read from the existing service account file
}

# ─── SSH Helper ───────────────────────────────────────────────────────────────

def create_ssh_client():
    """Create and return SSH client connected to VPS."""
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    
    key = paramiko.RSAKey.from_private_key_file(PEM_KEY_PATH)
    client.connect(hostname=VPS_HOST, port=VPS_PORT, username=VPS_USER, pkey=key, timeout=30)
    
    print(f'[SSH] Connected to {VPS_HOST} as {VPS_USER}')
    return client

def run_command(client, cmd, timeout=120):
    """Run a command on VPS and return output."""
    print(f'[CMD] {cmd[:100]}...' if len(cmd) > 100 else f'[CMD] {cmd}')
    stdin, stdout, stderr = client.exec_command(cmd, timeout=timeout)
    out = stdout.read().decode().strip()
    err = stderr.read().decode().strip()
    exit_code = stdout.channel.recv_exit_status()
    
    if exit_code != 0:
        print(f'[WARN] Exit code {exit_code}')
        if err:
            print(f'[STDERR] {err[:500]}')
    
    if out:
        # Only print first 500 chars
        print_out = out[:500]
        if len(out) > 500:
            print_out += '...'
        print(f'[OUT] {print_out}')
    
    return out, err, exit_code

def upload_file(sftp, local_path, remote_path):
    """Upload a file via SFTP."""
    os.makedirs(os.path.dirname(local_path) or '.', exist_ok=True)
    sftp.put(local_path, remote_path)
    print(f'[SFTP] Uploaded: {os.path.basename(local_path)} -> {remote_path}')

def upload_directory(sftp, local_dir, remote_dir):
    """Recursively upload a directory via SFTP."""
    for item in os.listdir(local_dir):
        local_path = os.path.join(local_dir, item)
        remote_path = f'{remote_dir}/{item}'
        
        if os.path.isfile(local_path):
            # Skip node_modules and other non-essential files
            if 'node_modules' in local_path or '.git' in local_path:
                continue
            sftp.put(local_path, remote_path)
            print(f'[SFTP] {os.path.basename(local_path)}')
        elif os.path.isdir(local_path):
            try:
                sftp.stat(remote_path)
            except FileNotFoundError:
                sftp.mkdir(remote_path)
            upload_directory(sftp, local_path, remote_path)

# ─── Deployment Steps ─────────────────────────────────────────────────────────

def install_dependencies(client):
    """Install Node.js, nginx, pm2, certbot on VPS."""
    print('\n=== Step 1: Installing system dependencies ===')
    
    # Check if Node.js is already installed
    out, _, _ = run_command(client, 'node --version 2>/dev/null')
    if out:
        print(f'[INFO] Node.js already installed: {out}')
    else:
        print('[INFO] Installing Node.js 20.x...')
        run_command(client, '''
            curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash - && \
            sudo apt-get install -y nodejs
        ''', timeout=300)
    
    # Check npm
    out, _, _ = run_command(client, 'npm --version 2>/dev/null')
    if out:
        print(f'[INFO] npm already installed: {out}')
    
    # Install nginx
    run_command(client, 'nginx -v 2>&1 || sudo apt-get install -y nginx', timeout=120)
    
    # Install pm2 globally
    run_command(client, 'sudo npm install -g pm2', timeout=120)
    
    # Install certbot for SSL
    run_command(client, 'sudo apt-get install -y certbot python3-certbot-nginx 2>/dev/null || true', timeout=120)
    
    print('\n=== Step 1 Complete: Dependencies installed ===')

def deploy_backend(client):
    """Deploy backend code to VPS."""
    print('\n=== Step 2: Deploying backend code ===')
    
    sftp = client.open_sftp()
    
    # Create remote directories
    for dir_path in [REMOTE_BASE_DIR, REMOTE_BACKEND_DIR, f'{REMOTE_BACKEND_DIR}/src']:
        try:
            sftp.stat(dir_path)
        except FileNotFoundError:
            sftp.mkdir(dir_path)
            print(f'[SFTP] Created directory: {dir_path}')
    
    # Upload source files
    local_src = os.path.join(LOCAL_BACKEND_DIR, 'src')
    upload_directory(sftp, local_src, f'{REMOTE_BACKEND_DIR}/src')
    
    # Upload package.json
    upload_file(sftp, os.path.join(LOCAL_BACKEND_DIR, 'package.json'), f'{REMOTE_BACKEND_DIR}/package.json')
    
    # Upload .env.example
    upload_file(sftp, os.path.join(LOCAL_BACKEND_DIR, '.env.example'), f'{REMOTE_BACKEND_DIR}/.env.example')
    
    sftp.close()
    print('\n=== Step 2 Complete: Backend code deployed ===')

def setup_environment(client, jwt_secret, qr_secret, firebase_private_key):
    """Create .env file on VPS."""
    print('\n=== Step 3: Setting up environment ===')
    
    env_content = f'''# UjianKu API Server Environment
NODE_ENV=production
PORT=3000
API_VERSION=2.0.0

# JWT Secret
JWT_SECRET={jwt_secret}

# QR Code Signing Secret
QR_SECRET={qr_secret}

# Firebase Service Account
FIREBASE_PROJECT_ID=all-xl-xxl
FIREBASE_CLIENT_EMAIL=firebase-adminsdk-fbsvc@all-xl-xxl.iam.gserviceaccount.com
FIREBASE_PRIVATE_KEY="{firebase_private_key}"
FIREBASE_DATABASE_URL=https://all-xl-xxl-default-rtdb.asia-southeast1.firebasedatabase.app

# CORS (use your domain or * for all)
CORS_ORIGINS=*

# Admin default password
ADMIN_DEFAULT_PASSWORD=admin123
'''
    
    # Write env file via SFTP
    sftp = client.open_sftp()
    env_path = f'{REMOTE_BACKEND_DIR}/.env'
    
    with sftp.open(env_path, 'w') as f:
        f.write(env_content)
    
    sftp.chmod(env_path, stat.S_IRUSR | stat.S_IWUSR)
    sftp.close()
    
    print('[INFO] .env file created')
    print('\n=== Step 3 Complete: Environment configured ===')

def install_node_modules(client):
    """Install npm dependencies on VPS."""
    print('\n=== Step 4: Installing npm dependencies ===')
    
    run_command(client, f'cd {REMOTE_BACKEND_DIR} && npm install --production', timeout=300)
    
    print('\n=== Step 4 Complete: Dependencies installed ===')

def configure_nginx(client):
    """Configure nginx as reverse proxy."""
    print('\n=== Step 5: Configuring nginx ===')
    
    nginx_config = f'''server {{
    listen 80;
    server_name {VPS_HOST} api.ujianku.app;

    client_max_body_size 20M;

    # API reverse proxy
    location /api/ {{
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
        proxy_read_timeout 300s;
        proxy_connect_timeout 75s;
    }}

    # WebSocket proxy
    location /ws {{
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_read_timeout 86400s;
    }}

    # Health check endpoint
    location /health {{
        proxy_pass http://127.0.0.1:3000/api/health;
        proxy_http_version 1.1;
    }}
}}'''
    
    # Write nginx config
    sftp = client.open_sftp()
    config_path = '/etc/nginx/sites-available/ujianku-api'
    
    with sftp.open(config_path, 'w') as f:
        f.write(nginx_config)
    
    sftp.close()
    
    # Enable site and restart nginx
    run_command(client, f'''
        sudo ln -sf {config_path} /etc/nginx/sites-enabled/ujianku-api && \
        sudo rm -f /etc/nginx/sites-enabled/default && \
        sudo nginx -t && \
        sudo systemctl restart nginx && \
        sudo systemctl enable nginx
    ''', timeout=60)
    
    print('\n=== Step 5 Complete: nginx configured ===')

def start_application(client):
    """Start the application with pm2."""
    print('\n=== Step 6: Starting application ===')
    
    run_command(client, f'''
        cd {REMOTE_BACKEND_DIR} && \
        pm2 delete ujianku-api 2>/dev/null; \
        pm2 start src/server.js --name ujianku-api && \
        pm2 save && \
        pm2 startup 2>/dev/null | tail -1 | sudo bash 2>/dev/null || true
    ''', timeout=60)
    
    # Wait and check status
    time.sleep(3)
    out, _, _ = run_command(client, 'pm2 status ujianku-api')
    print(f'\n[STATUS] {out}')
    
    # Test health endpoint
    time.sleep(2)
    out, _, code = run_command(client, f'curl -s http://127.0.0.1:3000/api/health')
    if code == 0 and out:
        try:
            health = json.loads(out)
            print(f'\n[HEALTH] API is running! Version: {health.get("data", {}).get("version", "unknown")}')
        except:
            print(f'[HEALTH] Response: {out[:200]}')
    
    print('\n=== Step 6 Complete: Application started ===')

def open_firewall(client):
    """Open necessary ports in firewall."""
    print('\n=== Step 7: Configuring firewall ===')
    
    run_command(client, '''
        sudo ufw allow 22/tcp 2>/dev/null || true
        sudo ufw allow 80/tcp 2>/dev/null || true
        sudo ufw allow 443/tcp 2>/dev/null || true
        sudo ufw --force enable 2>/dev/null || true
        echo "Firewall configured (ufw)"
    ''', timeout=30)
    
    print('\n=== Step 7 Complete: Firewall configured ===')

# ─── Main ─────────────────────────────────────────────────────────────────────

def main():
    print('╔══════════════════════════════════════════════════╗')
    print('║      UjianKu VPS Deployment Tool                ║')
    print('╚══════════════════════════════════════════════════╝')
    
    # Generate secrets
    import secrets
    jwt_secret = secrets.token_hex(32)
    qr_secret = secrets.token_hex(32)
    
    # Try to read Firebase private key from the existing service account
    firebase_key_path = os.path.join(os.path.dirname(__file__), '..', 'upload', 'service-account.json')
    firebase_private_key = ''
    
    if os.path.exists(firebase_key_path):
        try:
            with open(firebase_key_path) as f:
                sa_data = json.load(f)
                firebase_private_key = sa_data.get('private_key', '')
            print(f'[INFO] Firebase service account loaded from {firebase_key_path}')
        except Exception as e:
            print(f'[WARN] Could not read service account: {e}')
    else:
        print(f'[WARN] Service account file not found at {firebase_key_path}')
        print('[INFO] You will need to manually set FIREBASE_PRIVATE_KEY in .env on VPS')
    
    try:
        # Connect to VPS
        client = create_ssh_client()
        
        # Run deployment steps
        install_dependencies(client)
        deploy_backend(client)
        setup_environment(client, jwt_secret, qr_secret, firebase_private_key)
        install_node_modules(client)
        configure_nginx(client)
        start_application(client)
        open_firewall(client)
        
        # Print summary
        print('\n' + '=' * 55)
        print('  DEPLOYMENT COMPLETE!')
        print('=' * 55)
        print(f'  API URL:      http://{VPS_HOST}/api/health')
        print(f'  WebSocket:    ws://{VPS_HOST}/ws')
        print(f'  Backend Dir:  {REMOTE_BACKEND_DIR}')
        print(f'  JWT Secret:   {jwt_secret[:16]}...')
        print(f'  QR Secret:    {qr_secret[:16]}...')
        print()
        print('  To check status: ssh ubuntu@47.128.235.65 "pm2 status"')
        print('  To view logs:   ssh ubuntu@47.128.235.65 "pm2 logs ujianku-api"')
        print('  To restart:     ssh ubuntu@47.128.235.65 "pm2 restart ujianku-api"')
        print('=' * 55)
        
        client.close()
        print('\n[SSH] Connection closed')
        
    except Exception as e:
        print(f'\n[FATAL] Deployment failed: {e}')
        sys.exit(1)

if __name__ == '__main__':
    main()
