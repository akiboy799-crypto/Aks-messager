const fs = require("fs");
const src = process.env.HOME + "/aks-apk/build/with-dex.apk";
const dst = process.env.HOME + "/aks-apk/build/aligned.apk";
fs.copyFileSync(src, dst);
console.log("Prepared:", dst);
