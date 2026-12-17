include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-ssh-guard
PKG_VERSION:=0.2.0
PKG_RELEASE:=2
PKGARCH:=all
PKG_LICENSE:=MIT

include $(INCLUDE_DIR)/package.mk

define Package/luci-app-ssh-guard
  SECTION:=luci
  CATEGORY:=LuCI
  SUBMENU:=3. Applications
  TITLE:=Protected SSH target management
  DEPENDS:=+luci-base +rpcd +ssh-guard
endef

define Package/luci-app-ssh-guard/description
  Manage protected public IPv4 SSH targets and display router/client protection
  status through a narrowly scoped rpcd interface.
endef

define Build/Prepare
endef

define Build/Compile
endef

define Package/luci-app-ssh-guard/install
	$(INSTALL_DIR) $(1)/lib/upgrade/keep.d
	$(INSTALL_DATA) ./lib/upgrade/keep.d/luci-app-ssh-guard $(1)/lib/upgrade/keep.d/luci-app-ssh-guard
	$(INSTALL_DIR) $(1)/www/luci-static/resources/view/services
	$(INSTALL_DATA) ./www/luci-static/resources/view/services/ssh_guard_v4.js $(1)/www/luci-static/resources/view/services/ssh_guard_v4.js
	$(INSTALL_DIR) $(1)/www/luci-static/resources/ssh-guard
	$(INSTALL_DATA) ./www/luci-static/resources/ssh-guard/targets.css $(1)/www/luci-static/resources/ssh-guard/targets.css
	$(INSTALL_DIR) $(1)/usr/share/luci/menu.d
	$(INSTALL_DATA) ./usr/share/luci/menu.d/luci-app-ssh-guard.json $(1)/usr/share/luci/menu.d/luci-app-ssh-guard.json
	$(INSTALL_DIR) $(1)/usr/share/rpcd/acl.d
	$(INSTALL_DATA) ./usr/share/rpcd/acl.d/luci-app-ssh-guard.json $(1)/usr/share/rpcd/acl.d/luci-app-ssh-guard.json
endef

$(eval $(call BuildPackage,luci-app-ssh-guard))
