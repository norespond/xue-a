/**
 * 功能开关。改动后重新构建生效。
 */
export const features = {
  /**
   * Live2D 看板暂时下线（后续重做）。
   * 重新启用时：确认 public/live2d 模型齐全，将此处改为 true，再 npm run build。
   */
  live2d: false,
} as const;
