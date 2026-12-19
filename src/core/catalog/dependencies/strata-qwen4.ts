import { STRATA_REVISION, STRATA_ENGINE_RELEASE } from "./strata.js";

export const STRATA_QWEN4_ENGINE_VERSION = "0.1.84";
export const STRATA_QWEN4_ENGINE_MANIFEST_SHA256 = "aa481142b493b1bf2520549edece54b110320acb5c0e7d70b2d6c89339355671";
export const STRATA_QWEN4_PREVIOUS_MANIFESTS: Readonly<Record<string, string>> = {
  "0.1.83": "a48a49bb8cfc342388240658443f0cf1521e416d2c9e3c4cec425787c5767110",
  "0.1.81": "e103f39636f81188d8bb81e8649d290cf8ecf3c44ae8592bf30e368be4fdb407",
  "0.1.79": "3d861a82dc9d5790ccd68f07062cf4c2c33bb98f67708bf9e920d3edd336454d",
  "0.1.77": "1af380761003de9aa809cf1843a85351fb959fca3ad8d76bdf25bf9b9bb477ae"
};
export const STRATA_QWEN4_ENGINE = {
  url: `https://github.com/Niko1221/Strata/releases/download/v${STRATA_ENGINE_RELEASE}/strata-q4-lite-${STRATA_QWEN4_ENGINE_VERSION}-windows-x86_64-cuda-cuda13.tar.gz`,
  bytes: 539093894,
  sha256: "6c7802119c9f179e1c1a39e6c15e55c02df3763a0066ac831d59217e5281b795",
  revision: STRATA_REVISION
};
