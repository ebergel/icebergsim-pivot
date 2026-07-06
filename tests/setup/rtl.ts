// Explicit RTL cleanup — auto-cleanup needs vitest globals, which we don't use.
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

afterEach(() => cleanup());
