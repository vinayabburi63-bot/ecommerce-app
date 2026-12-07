const path = require("node:path");
const { app, BrowserWindow, dialog, shell } = require("electron");

app.setName("FirstStep");

let apiServer;
let mainWindow;

function waitForServer(server) {
  return new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
}

async function createWindow() {
  const backendEntry = app.isPackaged
    ? path.join(process.resourcesPath, "backend", "server.js")
    : path.join(__dirname, "..", "backend", "server.js");
  const { startServer } = require(backendEntry);
  apiServer = startServer(0, "127.0.0.1");
  await waitForServer(apiServer);

  const address = apiServer.address();
  const apiBaseUrl = `http://127.0.0.1:${address.port}`;
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 980,
    minHeight: 680,
    title: "FirstStep — Find your first job",
    backgroundColor: "#fbfaf6",
    icon: path.join(__dirname, "assets", "firststep.ico"),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      additionalArguments: [`--firststep-api-url=${apiBaseUrl}`],
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) shell.openExternal(url);
    return { action: "deny" };
  });
  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  const frontendEntry = app.isPackaged
    ? path.join(app.getAppPath(), "frontend", "build", "index.html")
    : path.join(__dirname, "..", "frontend", "build", "index.html");
  await mainWindow.loadFile(frontendEntry);
}

app.whenReady().then(createWindow).catch(error => {
  dialog.showErrorBox(
    "FirstStep could not start",
    `The job feed service failed to start.\n\n${error.message}`
  );
  app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

app.on("before-quit", () => {
  if (apiServer) apiServer.close();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
