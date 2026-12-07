'use strict';
const catalyst = require('zcatalyst-sdk-node');
const { loadConfig } = require('./src/config');
const { createApp } = require('./src/app');

// Beauty Guild Portal V2 backend, Advanced I/O. Served at /server/beauty_guild_api/*.
// Read-only courses, addresses and opt-in authenticated CRM record reads.
const config = loadConfig();

module.exports = createApp({
  config,
  async getCurrentUser(req) {
    const user = await catalyst.initialize(req).userManagement().getCurrentUser();
    if (!user || !user.user_id || user.status !== 'ACTIVE' || user.is_confirmed !== true) return null;
    return {
      id: String(user.user_id),
      email: String(user.email_id || '')
        .trim()
        .toLowerCase(),
    };
  },
  // Catalyst Authentication's user management, for the staff sign-in help routes (src/staffAccount.js).
  getUserManagement(req) {
    return catalyst.initialize(req).userManagement();
  },
  // The default Catalyst Cache segment, for the staff open-tab list (src/staffTabs.js). A missing key reads as null.
  getTabStore(req) {
    const segment = catalyst.initialize(req).cache().segment();
    return {
      async get(key) {
        try {
          return await segment.getValue(key);
        } catch {
          return null;
        }
      },
      async put(key, value, hours) {
        try {
          await segment.put(key, value, hours);
        } catch {
          await segment.update(key, value, hours);
        }
      },
    };
  },
  async getWorkdriveHeaders(req) {
    const { headers } = await catalyst
      .initialize(req)
      .connections()
      .getConnectionCredentials(config.workdriveConnectionName);
    return headers;
  },
  async getCreatorHeaders(req) {
    const { headers } = await catalyst
      .initialize(req)
      .connections()
      .getConnectionCredentials(config.creatorConnectionName);
    return headers;
  },
  async getAnalyticsHeaders(req) {
    const { headers } = await catalyst
      .initialize(req)
      .connections()
      .getConnectionCredentials(config.analyticsConnectionName);
    return headers;
  },
  async getCrmHeaders(req) {
    const { headers } = await catalyst.initialize(req).connections().getConnectionCredentials(config.crmConnectionName);
    return headers;
  },
});
