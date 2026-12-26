// This file is required for Expo/React Native SQLite migrations - https://orm.drizzle.team/quick-sqlite/expo

import journal from './meta/_journal.json';
import m0000 from './0000_serious_princess_powerful.sql';
import m0001 from './0001_conscious_doorman.sql';
import m0002 from './0002_cool_thunderbolt.sql';
import m0003 from './0003_day_key.sql';
import m0004 from './0004_day_key_backfill.sql';

  export default {
    journal,
    migrations: {
      m0000,
m0001,
m0002,
m0003,
m0004
    }
  }
  