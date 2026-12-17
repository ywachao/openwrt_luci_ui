# SPDX-License-Identifier: Apache-2.0

include $(TOPDIR)/rules.mk

LUCI_TITLE:=Qinglan theme for LuCI
LUCI_DEPENDS:=+luci-base
LUCI_PKGARCH:=all
PKG_VERSION:=2.0.0
PKG_RELEASE:=1
PKG_LICENSE:=Apache-2.0 GPL-2.0-or-later ISC MIT OFL-1.1

# Preserve modern selectors, embedded icon notices, and portable ucode templates.
LUCI_MINIFY_CSS:=0
LUCI_MINIFY_JS:=0
LUCI_MINIFY_UT:=0
CONFIG_LUCI_UTMIN:=

# A payload under /etc/uci-defaults would make apk's default_postinst run
# an unqualified uci commit, including unrelated pending CLI edits.
define Package/luci-theme-qinglan/postinst
#!/bin/sh
helper=/usr/libexec/luci-theme-qinglan/register
if [ -n "$${IPKG_INSTROOT}" ]; then
	# prepare_rootfs executes this on the host. Defer registration until boot.
	defaults="$${IPKG_INSTROOT}/etc/uci-defaults"
	mkdir -p "$$defaults" || exit 1
	printf '%s\n' '#!/bin/sh' "[ ! -f '$$helper' ] || /bin/sh '$$helper'" > "$$defaults/90_luci-theme-qinglan"
else
	/bin/sh "$$helper"
	[ ! -x /etc/init.d/rpcd ] || /etc/init.d/rpcd restart >/dev/null 2>&1 || true
fi
endef

define Package/luci-theme-qinglan/postrm
#!/bin/sh
[ -z "$${IPKG_INSTROOT}" ] || exit 0
[ "$$1" != upgrade ] || exit 0
[ ! -e /usr/share/ucode/luci/template/themes/qinglan/header.ut ] || exit 0
active="$$(uci -q get /etc/config/luci.main.mediaurlbase)"
registered="$$(uci -q get /etc/config/luci.themes.Qinglan)"
[ "$$active" = /luci-static/qinglan ] || [ "$$registered" = /luci-static/qinglan ] || exit 0
if [ "$$active" = /luci-static/qinglan ]; then
	theme_available() {
		local path="$$1" theme="$${1##*/}"
		case "$$path" in /*) ;; *) return 1 ;; esac
		case "$$theme" in ''|.|..|qinglan|*[!A-Za-z0-9_-]*) return 1 ;; esac
		[ -d "/www$$path" ] || return 1
		[ -f "/usr/share/ucode/luci/template/themes/$$theme/header.ut" ] ||
			[ -f "/usr/lib/lua/luci/view/themes/$$theme/header.htm" ]
	}
	fallback=
	for key in $$(uci -q show /etc/config/luci.themes | sed -n 's/^luci\.themes\.\([A-Za-z0-9_]*\)=.*/\1/p'); do
		path="$$(uci -q get "/etc/config/luci.themes.$$key")"
		if theme_available "$$path"; then fallback="$$path"; break; fi
	done
	if [ -z "$$fallback" ]; then
		for header in /usr/share/ucode/luci/template/themes/*/header.ut /usr/lib/lua/luci/view/themes/*/header.htm; do
			[ -f "$$header" ] || continue
			dir="$${header%/*}"
			path="/luci-static/$${dir##*/}"
			if theme_available "$$path"; then fallback="$$path"; break; fi
		done
	fi
	if [ -n "$$fallback" ]; then
		uci set "/etc/config/luci.main.mediaurlbase=$$fallback" || exit 1
	else
		uci -q delete /etc/config/luci.main.mediaurlbase || exit 1
	fi
fi
if [ "$$registered" = /luci-static/qinglan ]; then
	uci -q delete /etc/config/luci.themes.Qinglan || exit 1
fi
endef

include $(TOPDIR)/feeds/luci/luci.mk

# call BuildPackage - OpenWrt buildroot signature
