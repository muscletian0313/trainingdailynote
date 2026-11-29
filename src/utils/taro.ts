import Taro from '@tarojs/taro';

/**
 * Taro 的交互/导航 API 在「用户取消」时（点击遮罩、点取消、返回失败等）会以
 * { errMsg: 'xxx:fail ...' } 这种**普通对象**拒绝返回的 Promise；即便传入了 fail 回调，
 * Promise 依然会 reject。若不做处理就会产生 unhandledrejection，
 * 预览环境会直接弹出「应用程序异常 / Error: [object Object]」。
 *
 * 这里统一包一层：捕获拒绝并降级为 warn 日志，避免无意义的异常弹窗。
 * 注意：getStorageSync 等同步 API 不涉及 Promise，无需包装。
 *
 * ⚠️ 平台限制（踩过的坑）：showModal 的 confirmText / cancelText 最多 4 个字符，
 * 超出会被直接拒绝并静默失败，务必保证文案不超过 4 个字。
 */

type ToastOption = Parameters<typeof Taro.showToast>[0];
type ModalOption = Parameters<typeof Taro.showModal>[0];
type ActionSheetOption = Parameters<typeof Taro.showActionSheet>[0];
type NavigateToOption = Parameters<typeof Taro.navigateTo>[0];
type RedirectToOption = Parameters<typeof Taro.redirectTo>[0];
type SwitchTabOption = Parameters<typeof Taro.switchTab>[0];
type NavigateBackOption = Parameters<typeof Taro.navigateBack>[0];
type NavigationBarTitleOption = Parameters<typeof Taro.setNavigationBarTitle>[0];

function ignoreRejection(reason: unknown): void {
  console.warn('[Taro] 交互已取消或调用失败（已忽略）:', reason);
}

export function showToast(options: ToastOption): void {
  Taro.showToast(options).catch(ignoreRejection);
}

export function showModal(options: ModalOption): void {
  Taro.showModal(options).catch(ignoreRejection);
}

export function showActionSheet(options: ActionSheetOption): void {
  Taro.showActionSheet(options).catch(ignoreRejection);
}

export function navigateTo(options: NavigateToOption): void {
  Taro.navigateTo(options).catch(ignoreRejection);
}

export function redirectTo(options: RedirectToOption): void {
  Taro.redirectTo(options).catch(ignoreRejection);
}

export function switchTab(options: SwitchTabOption): void {
  Taro.switchTab(options).catch(ignoreRejection);
}

export function navigateBack(options?: NavigateBackOption): void {
  Taro.navigateBack(options).catch(ignoreRejection);
}

export function setNavigationBarTitle(options: NavigationBarTitleOption): void {
  Taro.setNavigationBarTitle(options).catch(ignoreRejection);
}

/**
 * 播放本地提示音（例如组间歇结束），只响一声。
 * 每次都用独立实例并在播完后销毁，避免复用实例时被循环播放。
 * @param src 包内绝对路径，例如 /assets/audio/rest-beep.mp3
 * @param volume 相对音量 0~1，实际响度还会叠加系统音量
 */
export function playSound(src: string, volume = 1): void {
  try {
    const context = Taro.createInnerAudioContext();
    context.loop = false;
    // 不设置 obeyMuteSwitch：保持系统静音键优先，静音模式不发声
    context.volume = Math.min(1, Math.max(0, volume));
    context.src = src;
    const release = () => {
      context.offEnded(release);
      context.offError(release);
      context.destroy();
    };
    context.onEnded(release);
    context.onError(release);
    context.play();
  } catch (error) {
    console.warn('[Taro] 播放提示音失败:', error);
  }
}

/** 短震动（部分机型 / 系统设置关闭时可能无效） */
export function vibrate(): void {
  try {
    Taro.vibrateShort().catch(ignoreRejection);
  } catch (error) {
    console.warn('[Taro] 震动失败:', error);
  }
}

/**
 * 带输入框的弹窗，返回用户输入的文字；点取消或输入为空都返回 null。
 * 微信小程序从基础库 2.17.1 起支持 editable，Taro 的类型定义里还没补，
 * 这里统一收敛掉这层断言；H5 不支持输入框，调用方应先判断平台。
 */
export function showPromptModal(options: {
  title: string;
  placeholder: string;
  value?: string;
  confirmText?: string;
  cancelText?: string;
}): Promise<string | null> {
  return new Promise((resolve) => {
    const modalOption = {
      title: options.title,
      content: options.value ?? '',
      confirmText: options.confirmText ?? '保存',
      cancelText: options.cancelText ?? '没有',
      editable: true,
      placeholderText: options.placeholder,
      success: (res: { confirm: boolean; content?: string }) => {
        if (!res.confirm) {
          resolve(null);
          return;
        }
        const text = (res.content ?? '').trim();
        resolve(text || null);
      },
      fail: () => resolve(null)
    } as unknown as Parameters<typeof Taro.showModal>[0];

    Taro.showModal(modalOption).catch(() => resolve(null));
  });
}
