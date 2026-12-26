/**
 * Web build of the React interface for Tauri (no Node, no Electron):
 * `electron`, `electron-store` and `os` resolve to small adapters in src/tauri
 */
import 'webpack-dev-server';
import path from 'path';
import webpack from 'webpack';
import HtmlWebpackPlugin from 'html-webpack-plugin';
import MiniCssExtractPlugin from 'mini-css-extract-plugin';
import TerserPlugin from 'terser-webpack-plugin';
import CssMinimizerPlugin from 'css-minimizer-webpack-plugin';
import TsconfigPathsPlugins from 'tsconfig-paths-webpack-plugin';
import webpackPaths from './webpack.paths';

const isDev = process.env.NODE_ENV !== 'production';
const adapters = path.join(webpackPaths.srcPath, 'tauri');
const cssLoader = isDev ? 'style-loader' : MiniCssExtractPlugin.loader;

const configuration: webpack.Configuration = {
  mode: isDev ? 'development' : 'production',
  target: 'web',
  devtool: isDev ? 'cheap-module-source-map' : false,
  stats: 'errors-only',
  entry: path.join(webpackPaths.srcRendererPath, 'index.tsx'),
  output: {
    path: path.join(webpackPaths.rootPath, 'release', 'tauri-dist'),
    publicPath: '/',
    filename: 'renderer.js',
    clean: true,
  },
  module: {
    rules: [
      {
        test: /\.[jt]sx?$/,
        exclude: /node_modules/,
        use: {
          loader: 'ts-loader',
          options: { transpileOnly: true, compilerOptions: { module: 'esnext' } },
        },
      },
      {
        test: /\.s?(c|a)ss$/,
        use: [
          cssLoader,
          { loader: 'css-loader', options: { modules: true, importLoaders: 1 } },
          'sass-loader',
        ],
        include: /\.module\.s?(c|a)ss$/,
      },
      {
        test: /\.s?css$/,
        use: [cssLoader, 'css-loader', 'sass-loader'],
        exclude: /\.module\.s?(c|a)ss$/,
      },
      { test: /\.(woff|woff2|eot|ttf|otf|png|jpg|jpeg|gif)$/i, type: 'asset/resource' },
      {
        test: /\.svg$/,
        use: [
          {
            loader: '@svgr/webpack',
            options: { prettier: false, svgo: false, titleProp: true, ref: true },
          },
          'file-loader',
        ],
      },
    ],
  },
  resolve: {
    extensions: ['.js', '.jsx', '.json', '.ts', '.tsx'],
    modules: [webpackPaths.srcPath, 'node_modules'],
    plugins: [new TsconfigPathsPlugins()],
    alias: {
      electron$: path.join(adapters, 'electron.ts'),
      'electron-store$': path.join(adapters, 'store.ts'),
      // one axios for the app and the provider libraries (Rust adapter)
      axios$: path.dirname(require.resolve('axios/package.json')),
    },
    fallback: {
      fs: false,
      tls: false,
      net: false,
      zlib: false,
      http: false,
      https: false,
      stream: false,
      crypto: false,
      child_process: false,
      path: require.resolve('path-browserify'),
      url: require.resolve('url/'),
      util: require.resolve('util/'),
      events: require.resolve('events/'),
      buffer: require.resolve('buffer/'),
      process: require.resolve('process/browser'),
    },
  },
  plugins: [
    new webpack.ProvidePlugin({
      process: 'process/browser.js',
      Buffer: ['buffer', 'Buffer'],
    }),
    new webpack.DefinePlugin({
      'process.env.NODE_ENV': JSON.stringify(isDev ? 'development' : 'production'),
      // Android is built from another system: Tauri says which one it is for
      'process.platform': JSON.stringify(
        process.env.TAURI_ENV_PLATFORM === 'android' ? 'android' : process.platform,
      ),
      'process.type': '"renderer"',
    }),
    new HtmlWebpackPlugin({
      filename: 'index.html',
      template: path.join(webpackPaths.srcRendererPath, 'index.ejs'),
      isBrowser: true,
      isDevelopment: isDev,
    }),
    ...(isDev ? [] : [new MiniCssExtractPlugin({ filename: 'style.css' })]),
  ],
  optimization: isDev
    ? undefined
    : { minimize: true, minimizer: [new TerserPlugin(), new CssMinimizerPlugin()] },
  devServer: {
    port: 1212,
    hot: false,
    liveReload: true,
    historyApiFallback: true,
    client: { overlay: { errors: true, warnings: false, runtimeErrors: false } },
  },
};

export default configuration;
