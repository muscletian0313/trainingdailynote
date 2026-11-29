import { defineConfig, type UserConfigExport } from '@tarojs/cli';
import TsconfigPathsPlugin from 'tsconfig-paths-webpack-plugin';
import devConfig from './dev';
import prodConfig from './prod';
import vitePluginImp from 'vite-plugin-imp';
// https://taro-docs.jd.com/docs/next/config#defineconfig-辅助函数
export default defineConfig<'webpack5'>(async (merge, { command, mode }) => {
  const baseConfig: UserConfigExport<'webpack5'> = {
    projectName: 'rixunji',
    date: '2025-12-10',
    designWidth: 375,
    deviceRatio: {
      640: 2.34 / 2,
      750: 1,
      375: 2,
      828: 1.81 / 2,
    },
    sourceRoot: 'src',
    outputRoot: process.env.TARO_OUTPUT_DIR || 'dist',
    plugins: ['@tarojs/plugin-html'],
    defineConstants: {},
    copy: {
      // 音效等静态资源直接拷进产物（to 相对项目根目录）
      // 动作示范图随 misc 分包走，模板缩略图随 template 分包走，不依赖网络；食物图走云开发静态托管
      patterns: [
        { from: 'src/assets/audio', to: `${process.env.TARO_OUTPUT_DIR || 'dist'}/assets/audio` },
        { from: 'src/assets/foods', to: `${process.env.TARO_OUTPUT_DIR || 'dist'}/assets/foods` },
        { from: 'src/assets/muscle', to: `${process.env.TARO_OUTPUT_DIR || 'dist'}/assets/muscle` },
        { from: 'src/assets/muscle-art', to: `${process.env.TARO_OUTPUT_DIR || 'dist'}/assets/muscle-art` },
        { from: 'src/assets/body-art', to: `${process.env.TARO_OUTPUT_DIR || 'dist'}/assets/body-art` },
        {
          from: 'src/subpackages/template/assets/warmup',
          to: `${process.env.TARO_OUTPUT_DIR || 'dist'}/subpackages/template/assets/warmup`
        },
        {
          from: 'src/subpackages/template/assets/exercise-thumb',
          to: `${process.env.TARO_OUTPUT_DIR || 'dist'}/subpackages/template/assets/exercise-thumb`
        },
        {
          from: 'src/assets/exercise-demo',
          to: `${process.env.TARO_OUTPUT_DIR || 'dist'}/subpackages/misc/assets/exercise-demo`
        }
      ],
      options: {},
    },
    framework: 'react',
    compiler: {
      type: 'webpack5',
      prebundle: {
        enable: false,
      },
    },
    cache: {
      enable: false, // Webpack 持久化缓存配置，建议开启。默认配置请参考：https://docs.taro.zone/docs/config-detail#cache
    },
    mini: {
      postcss: {
        pxtransform: {
          enable: true,
          config: {
            selectorBlackList: ['nut-'],
          },
        },
        cssModules: {
          enable: true, // 开启 CSS Modules
          config: {
            namingPattern: 'module', // 仅 *.module.scss 生效
            generateScopedName: '[name]__[local]___[hash:base64:5]',
          },
        },
      },
      webpackChain(chain) {
        chain.resolve.plugin('tsconfig-paths').use(TsconfigPathsPlugin);
      },
    },
    h5: {
      publicPath: '/',
      staticDirectory: 'static',
      output: {
        filename: 'js/[name].[hash:8].js',
        chunkFilename: 'js/[name].[chunkhash:8].js',
      },
      miniCssExtractPluginOption: {
        ignoreOrder: true,
        filename: 'css/[name].[hash].css',
        chunkFilename: 'css/[name].[chunkhash].css',
      },
      postcss: {
        autoprefixer: {
          enable: true,
          config: {},
        },
        cssModules: {
          enable: true, // 开启 CSS Modules
          config: {
            namingPattern: 'module', // 仅 *.module.scss 生效
            generateScopedName: '[name]__[local]___[hash:base64:5]',
          },
        },
        pxtransform: {
          enable: true,
          config: {
            selectorBlackList: ['body'],
            baseFontSize: 37.5,
            unitPrecision: 5,
          },
        },
      },
      webpackChain(chain) {
        chain.resolve.plugin('tsconfig-paths').use(TsconfigPathsPlugin);
      },
    },
    rn: {
      appName: 'taroDemo',
      postcss: {
        cssModules: {
          enable: true,
        },
      },
    },
  };
  if (process.env.NODE_ENV === 'development') {
    // 本地开发构建配置（不混淆压缩）
    return merge({}, baseConfig, devConfig);
  }
  // 生产构建配置（默认开启压缩混淆等）
  return merge({}, baseConfig, prodConfig);
});
