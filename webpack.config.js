// webpack.config.js
// Bundles the extension into dist/. Each entry point becomes its own file
// so Chrome/Firefox can load them as separate extension contexts.

const path = require("path");
const CopyPlugin = require("copy-webpack-plugin");

const IS_FIREFOX = process.env.BROWSER === "firefox";

module.exports = {
  entry: {
    "background/service-worker": "./background/service-worker.js",
    "content/injector":          "./content/injector.js",
    "popup/popup":               "./popup/popup.js"
  },

  output: {
    path:     path.resolve(__dirname, "dist"),
    filename: "[name].js",
    // MV3 service workers don't support chunking — keep everything in one file per entry
    chunkFormat: false
  },

  module: {
    rules: [
      {
        test: /\.js$/,
        exclude: /node_modules/,
        use: {
          loader: "babel-loader",
          options: { presets: ["@babel/preset-env"] }
        }
      }
    ]
  },

  plugins: [
    new CopyPlugin({
      patterns: [
        // Copy the right manifest
        {
          from: IS_FIREFOX ? "manifest.firefox.json" : "manifest.json",
          to:   "manifest.json"
        },
        { from: "popup/index.html", to: "popup/index.html" },
        { from: "popup/popup.css",  to: "popup/popup.css"  },
        { from: "icons",            to: "icons"             }
      ]
    })
  ],

  // Source maps for development — strip in production via mode flag
  devtool: process.env.NODE_ENV === "production" ? false : "cheap-source-map",

  resolve: {
    alias: {
      // Lets any file do: import browser from 'webextension-polyfill'
      // and get the right shim on Chrome or the no-op on Firefox.
      "webextension-polyfill": path.resolve(
        __dirname,
        "node_modules/webextension-polyfill/dist/browser-polyfill.js"
      )
    }
  }
};
