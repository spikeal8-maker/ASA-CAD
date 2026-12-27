const path = require('node:path');
const { createRequire } = require('node:module');

const root = path.resolve(__dirname, '..');
const vendorModules = path.join(root, 'vendor/toubkal/node_modules');
const vendorRequire = createRequire(path.join(root, 'vendor/toubkal/package.json'));
const { HtmlRspackPlugin, DefinePlugin } = vendorRequire('@rspack/core');
const fileLoader = vendorRequire.resolve('file-loader');
const isDev = process.argv.includes('serve');
const revision = process.env.ASA_CAD_SOURCE_REVISION ?? '';

module.exports = {
  mode: isDev ? 'development' : 'production',
  entry: {
    main: path.join(root,'src/web/index.tsx'),
    preview: {
      import:path.join(root,'src/web/preview/entry.tsx'),
      filename:'preview.js',
      library:{type:'window',name:'mountAsaCadPreview',export:'default'},
    },
    picker: {
      import:path.join(root,'src/web/launcher/portalEntry.tsx'),
      filename:'choose-editor.js',
      library:{type:'window',name:'chooseAsaCadEditor',export:'default'},
    },
  },
  output: {
    path: path.join(root, 'dist/asa'),
    filename: isDev ? '[name].js' : '[name].[contenthash:8].js',
    chunkFilename: isDev ? '[name].js' : '[name].[contenthash:8].js',
    cssFilename: isDev ? '[name].css' : '[name].[contenthash:8].css',
    cssChunkFilename: isDev ? '[name].css' : '[name].[contenthash:8].css',
    publicPath: 'auto',
    clean: true,
  },
  resolve: {
    extensions: ['.ts', '.tsx', '.js', '.jsx', '.json'],
    modules: [vendorModules],
    fallback: {
      fs: false,
      path: false,
      crypto: false,
      os: false,
      stream: false,
      perf_hooks: false,
      worker_threads: false,
      module: false,
      url: false,
    },
  },
  module: {
    rules: [
      {
        test: /[\\/]@salusoft89[\\/]planegcs[\\/]dist[\\/]planegcs_dist[\\/]planegcs\.js$/,
        // Emscripten's Node-only branch contains new URL('./', import.meta.url).
        // Rspack would otherwise treat './' as an asset dependency at build time.
        // The browser path receives an explicit emitted wasmUrl from ASA instead.
        parser: { url: false },
      },
      {
        test: /\.(ts|tsx)$/,
        exclude: /node_modules/,
        use: {
          loader: 'builtin:swc-loader',
          options: {
            jsc: {
              parser: { syntax: 'typescript', tsx: true },
              transform: { react: { runtime: 'automatic' } },
              target: 'es2020',
            },
          },
        },
        type: 'javascript/auto',
      },
      {
        test: /\.wasm$/,
        type: 'javascript/auto',
        loader: fileLoader,
        options: {
          name: 'wasm/[name].[contenthash:8].[ext]',
        },
      },
      { test: /\.css$/, type: 'css' },
      { test: /\.(svg|png|jpg|jpeg|gif|ico)$/i, type: 'asset/resource' },
    ],
  },
  plugins: [
    new DefinePlugin({
      __ASA_CAD_REVISION__: JSON.stringify(/^[a-f0-9]{7,64}$/.test(revision) ? revision : isDev ? 'development' : 'unknown'),
    }),
    new HtmlRspackPlugin({
      chunks:['main'], template: path.join(root, 'src/web/index.html'),
      favicon: path.join(root, 'src/web/launcher/asa-lab-mark.svg'),
    }),
  ],
  optimization: {
    splitChunks: {
      chunks: 'all',
      cacheGroups: {
        react: {
          test: /[\\/]node_modules[\\/](react|react-dom)[\\/]/,
          name: 'vendor-react',
          priority: 20,
        },
      },
    },
  },
  devServer: {
    port: 8090,
    host: '0.0.0.0',
    historyApiFallback: true,
    hot: true,
    // Warnings (asset size hints) must not mask the running product in the
    // dev overlay; only real errors and runtime errors interrupt the page.
    client: {
      overlay: { errors: true, warnings: false, runtimeErrors: true },
    },
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
    static: false,
  },
};
