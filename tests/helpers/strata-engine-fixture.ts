/** Synthetic component for the mocked installer; its digest is isolated in that test.
 * Production archive/manifest digests remain pinned to the official release feed. */
export const strataEngineManifestFixture = () => JSON.stringify({
  schema_version: 2, id: "strata-engine", name: "strata-engine", version: "0.1.73",
  platform: "windows-x86_64", backend: "cuda", archs: ["sm_75", "sm_86", "sm_89", "sm_120", "compute_120"],
  min_driver: { nvidia: "580.65" }, build_id: "synthetic-installer-fixture", entrypoint: "strata.exe",
  files: ["strata.exe", "BUILD.json", "strata-vision.exe", "cublas64_13.dll", "cublasLt64_13.dll"]
    .map(path => ({ path, sha256: "f16d05ec6b29248d2c61adb1e9263f78e4f7bace1b955014a2d17872cfe4064d", bytes: 7 })),
  variant: "cuda13", notes: "Synthetic installer manifest; engine extraction and Python verification are mocked."
}, null, 1).replaceAll("\n", "\r\n") + "\r\n";
