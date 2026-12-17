#!/bin/sh
# SPDX-License-Identifier: Apache-2.0
# Optional installer for Qinglan L3 Tunnel & 3-State Device Routing backend on OpenWrt
set -e

SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"

echo "[1/4] Installing scripts and init services..."
mkdir -p /usr/local/sbin /etc/l3-tunnel
cp "$SCRIPT_DIR/l3-switch" /usr/local/sbin/l3-switch
chmod 0755 /usr/local/sbin/l3-switch

cp "$SCRIPT_DIR/l3-tunnel.init" /etc/init.d/l3-tunnel
cp "$SCRIPT_DIR/l3-direct-dns.init" /etc/init.d/l3-direct-dns
chmod 0755 /etc/init.d/l3-tunnel /etc/init.d/l3-direct-dns

echo "[2/4] Installing direct-dnsmasq.conf and example templates..."
if [ ! -f /etc/l3-tunnel/direct-dnsmasq.conf ]; then
	cp "$SCRIPT_DIR/direct-dnsmasq.conf" /etc/l3-tunnel/direct-dnsmasq.conf
fi
for ex in "$SCRIPT_DIR"/config-examples/*.example; do
	[ -f "$ex" ] || continue
	base="$(basename "$ex")"
	cp "$ex" "/etc/l3-tunnel/$base"
done
touch /etc/l3-tunnel/enabled-clients.txt /etc/l3-tunnel/direct-clients.txt /etc/l3-tunnel/bypass-ips.txt

echo "[3/4] Refreshing LuCI menu cache and rpcd..."
rm -rf /tmp/luci-indexcache* /tmp/luci-modulecache
[ -x /etc/init.d/rpcd ] && /etc/init.d/rpcd restart >/dev/null 2>&1 || true

echo "[4/4] Done!"
echo "Next steps:"
echo "  1. Fill in /etc/l3-tunnel/wg_us0.conf (chmod 600), /etc/l3-tunnel/sing-box.json, /etc/l3-tunnel/chnroute.txt, and /etc/l3-tunnel/bypass-ips.txt."
echo "  2. Enable and start services:"
echo "       /etc/init.d/l3-tunnel enable && /etc/init.d/l3-tunnel start"
echo "       /etc/init.d/l3-direct-dns enable && /etc/init.d/l3-direct-dns start"
echo "  3. Refresh LuCI — '应用与服务 → L3 透明隧道' will appear automatically."
