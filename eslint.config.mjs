import { defineConfig } from 'eslint/config';
import expo from 'eslint-config-expo/flat.js';

export default defineConfig([
  expo,
  { ignores: ['.expo/**', 'dist/**', 'ios/**', 'android/**', 'web/lib/supabase/database.types.ts'] },
  { files: ['src/web/Meetups.tsx'], rules: { 'react-hooks/purity': 'warn' } },
]);
