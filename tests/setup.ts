// Vitest global test setup
// Add any global mocks, polyfills, or test utilities here.
// This file is loaded before every test file.

import { config } from "dotenv";

config();
config({ path: ".env.local", override: true });

// Example: suppress console.error noise in tests unless explicitly needed
// vi.spyOn(console, 'error').mockImplementation(() => {});
