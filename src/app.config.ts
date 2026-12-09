export default defineAppConfig({
  pages: [
    'pages/home/index',
    'pages/diet/index',
    'pages/plans/index',
    'pages/exercises/index',
    'pages/stats/index',
    'pages/mine/index',
    'pages/session/index',
    'pages/plan-edit/index',
    'pages/plan-detail/index'
  ],
  subPackages: [
    {
      root: 'subpackages/diet',
      pages: [
        'meal/index',
        'food-picker/index',
        'diet-day/index',
        'day-plans/index',
        'diet-target/index'
      ]
    },
    {
      // 模板详情页主包放不下（含热身 / 动作缩略图），单开一个小分包
      root: 'subpackages/template',
      pages: ['detail/index']
    },
    {
      root: 'subpackages/misc',
      pages: [
        'body/index',
        'exercise-detail/index',
        'plan-share/index',
        'onboarding/index',
        'session-result/index'
      ]
    }
  ],
  /** 饮食分包很小，首页和日历空闲时预下载，进入饮食页不再等分包启动。 */
  preloadRule: {
    'pages/home/index': {
      network: 'all',
      packages: ['subpackages/diet']
    },
    'pages/diet/index': {
      network: 'all',
      packages: ['subpackages/diet']
    },
    'pages/stats/index': {
      network: 'all',
      packages: ['subpackages/diet']
    }
  },
  window: {
    backgroundTextStyle: 'light',
    backgroundColor: '#101014',
    backgroundColorTop: '#101014',
    backgroundColorBottom: '#101014',
    navigationBarBackgroundColor: '#101014',
    navigationBarTitleText: '日训记',
    navigationBarTextStyle: 'white'
  },
  tabBar: {
    color: '#6f6f7d',
    selectedColor: '#ff6b2c',
    backgroundColor: '#16161b',
    borderStyle: 'black',
    list: [
      {
        pagePath: 'pages/home/index',
        text: '训练',
        iconPath: 'assets/tabbar/workout.png',
        selectedIconPath: 'assets/tabbar/workout-selected.png'
      },
      {
        pagePath: 'pages/diet/index',
        text: '饮食',
        iconPath: 'assets/tabbar/diet.png',
        selectedIconPath: 'assets/tabbar/diet-selected.png'
      },
      {
        pagePath: 'pages/exercises/index',
        text: '动作',
        iconPath: 'assets/tabbar/exercise.png',
        selectedIconPath: 'assets/tabbar/exercise-selected.png'
      },
      {
        pagePath: 'pages/stats/index',
        text: '日历',
        iconPath: 'assets/tabbar/stats.png',
        selectedIconPath: 'assets/tabbar/stats-selected.png'
      },
      {
        pagePath: 'pages/mine/index',
        text: '我的',
        iconPath: 'assets/tabbar/mine.png',
        selectedIconPath: 'assets/tabbar/mine-selected.png'
      }
    ]
  }
})
