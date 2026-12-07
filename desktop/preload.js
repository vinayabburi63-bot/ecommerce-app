const { contextBridge } = require("electron");

const apiArgument = process.argv.find(argument => argument.startsWith("--firststep-api-url="));

contextBridge.exposeInMainWorld("firstStepDesktop", {
  apiBaseUrl: apiArgument ? apiArgument.slice("--firststep-api-url=".length) : null,
});
