export interface WebViewErrorCopy {
  title: string;
  description: string;
  host?: string;
  detail?: string;
}

function extractHost(url?: string | null): string | undefined {
  if (!url || typeof url !== 'string') return undefined;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined;
    return parsed.hostname.replace(/^www\./i, '') || undefined;
  } catch {
    return undefined;
  }
}

function formatTechnicalDetail(errorCode?: number | null, errorDesc?: string | null): string | undefined {
  const cleanDesc = typeof errorDesc === 'string'
    ? errorDesc.trim().replace(/^net::/i, '')
    : '';
  const hasCode = typeof errorCode === 'number' && Number.isFinite(errorCode);

  if (cleanDesc && hasCode) {
    return `${cleanDesc} (${errorCode})`;
  }
  if (cleanDesc) return cleanDesc;
  if (hasCode) return `错误码 ${errorCode}`;
  return undefined;
}

/**
 * 将 WebView 主文档加载错误转成友好的中文提示，仅用于替换 react-native-webview 默认的白屏错误页。
 */
export function describeWebViewLoadError(params: {
  errorDomain?: string;
  errorCode?: number;
  errorDesc?: string;
  url?: string;
}): WebViewErrorCopy {
  const { errorCode, errorDesc, url } = params;
  const upperDesc = (errorDesc || '').toUpperCase();
  const host = extractHost(url);
  const detail = formatTechnicalDetail(errorCode, errorDesc);

  // 设备离线 / 网络断开
  if (
    upperDesc.includes('ERR_INTERNET_DISCONNECTED') ||
    upperDesc.includes('ERR_NETWORK_CHANGED') ||
    upperDesc.includes('ERR_ADDRESS_UNREACHABLE') ||
    errorCode === -1009 ||
    errorCode === -1020
  ) {
    return {
      title: '当前网络不可用',
      description: '请检查手机网络连接后点击重试。',
      host,
      detail,
    };
  }

  // 域名解析失败
  if (
    upperDesc.includes('ERR_NAME_NOT_RESOLVED') ||
    errorCode === -2 ||
    errorCode === -1003
  ) {
    return {
      title: '找不到该网站',
      description: '域名暂时无法解析，可能是网址已失效或当前网络异常。',
      host,
      detail,
    };
  }

  // 超时
  if (
    upperDesc.includes('ERR_TIMED_OUT') ||
    upperDesc.includes('ERR_CONNECTION_TIMED_OUT') ||
    errorCode === -8 ||
    errorCode === -1001
  ) {
    return {
      title: '网页加载超时',
      description: '目标站点响应过慢，可稍后重试或切换其他站点。',
      host,
      detail,
    };
  }

  // TLS / 证书错误
  if (
    upperDesc.includes('ERR_CERT_') ||
    upperDesc.includes('ERR_SSL_') ||
    errorCode === -11 ||
    (typeof errorCode === 'number' && errorCode <= -1200 && errorCode >= -1206)
  ) {
    return {
      title: '网站安全连接失败',
      description: '目标站点证书异常，暂时无法建立安全连接，建议切换其他站点。',
      host,
      detail,
    };
  }

  // 连接被重置 / 拒绝 / 中断（如局部网络/宽带拦截、代理出口异常或目标站点维护）
  if (
    upperDesc.includes('ERR_CONNECTION_RESET') ||
    upperDesc.includes('ERR_CONNECTION_REFUSED') ||
    upperDesc.includes('ERR_CONNECTION_CLOSED') ||
    upperDesc.includes('ERR_CONNECTION_ABORTED') ||
    upperDesc.includes('ERR_EMPTY_RESPONSE') ||
    errorCode === -6 ||
    errorCode === -1004 ||
    errorCode === -1005
  ) {
    return {
      title: '当前网站暂时无法访问',
      description: '连接被中断，可尝试切换 Wi-Fi / 手机流量后重试，或返回更换其他站点。',
      host,
      detail,
    };
  }

  return {
    title: '网页加载失败',
    description: '该站点暂时无法打开，可点击重试或切换其他站点。',
    host,
    detail,
  };
}
