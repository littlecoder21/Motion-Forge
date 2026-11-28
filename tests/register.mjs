// Registers a tiny resolver so `node --experimental-strip-types` can import the project's extensionless TypeScript modules.
import { register } from 'node:module';
register('./loader.mjs', import.meta.url);
