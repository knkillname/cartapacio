#!/usr/bin/env node
/**
 * Compatibility entrypoint forwarding to the shared packaged-app CDP smoke.
 * Kept so Fedora RPM smoke scripts can invoke a stable script path.
 */

import '../smoke/packaged-app-smoke.ts';
