#!/usr/bin/env bash
# ============================================================================
# 导入双订阅并生成「双车道 AI 零漏网」/etc/mihomo/config.yaml
#
#   sudo ./scripts/import-dual-lane.sh
#       （交互式分别粘贴主订阅与副订阅链接；输入不回显，不进入 shell 历史）
#   sudo ./scripts/import-dual-lane.sh --main-url-file FILE1 --jp-url-file FILE2
#       （自动化：从 600 权限文件读取两条订阅链接）
#
# 安全原则：
#   - 仅直连订阅服务，绝不经过第三方镜像站
#   - 订阅文件全部以 600 权限写入 /etc/mihomo/providers/
#   - 写入前用 mihomo -t 完整校验；失败时绝不覆盖原 /etc/mihomo/config.yaml
#   - 替换前自动备份旧配置为 /etc/mihomo/config.yaml.bak
# ============================================================================
set -Eeuo pipefail
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib.sh"

umask 077

MAIN_URL_FILE=""
JP_URL_FILE=""
MAIN_URL=""
JP_URL=""

while [ $# -gt 0 ]; do
  case "$1" in
    --main-url-file)
      MAIN_URL_FILE="${2:-}"
      [ -n "${MAIN_URL_FILE}" ] || die "--main-url-file 需要一个文件路径"
      shift 2
      ;;
    --main-url-file=*) MAIN_URL_FILE="${1#*=}"; shift ;;
    --jp-url-file)
      JP_URL_FILE="${2:-}"
      [ -n "${JP_URL_FILE}" ] || die "--jp-url-file 需要一个文件路径"
      shift 2
      ;;
    --jp-url-file=*) JP_URL_FILE="${1#*=}"; shift ;;
    -h|--help)
      cat <<'EOF'
用法：
  sudo ./scripts/import-dual-lane.sh
      交互式依次输入主订阅（Codex/日常，含美区）和副订阅（Google/AGY，含日区家宽）

  sudo ./scripts/import-dual-lane.sh --main-url-file FILE1 --jp-url-file FILE2
      从 600 权限本地文件读取两条订阅链接（适合自动化脚本，文件切勿提交 git）
EOF
      exit 0
      ;;
    *) die "未知参数：$1（--help 查看用法）" ;;
  esac
done

need_root
[ -x "${MIHOMO_BIN}" ] || die "未找到 mihomo，请先运行 MODE=cli sudo -E ./install.sh"

read_url() {
  local label="$1" file="$2" varname="$3" val=""
  if [ -n "${file}" ]; then
    [ -r "${file}" ] || die "无法读取 ${label} 文件：${file}"
    val="$(tr -d '\r\n' < "${file}")"
  elif [ -t 0 ]; then
    read -rsp "请输入${label}链接（输入不回显，不写历史）: " val
    echo
  else
    die "请在交互终端运行，或使用 --main-url-file 与 --jp-url-file 参数"
  fi
  [ -n "${val}" ] || die "${label}链接不能为空"
  case "${val}" in
    https://*) : ;;
    http://*) warn "${label}链接非 HTTPS，建议在后台切换为 HTTPS" ;;
    *) die "${label}链接必须以 http:// 或 https:// 开头" ;;
  esac
  printf -v "${varname}" '%s' "${val}"
}

read_url "主订阅（Codex/日常美区大流量）" "${MAIN_URL_FILE}" MAIN_URL
read_url "副订阅（Google/AGY 日区家宽）" "${JP_URL_FILE}" JP_URL

tmp_main="$(mktemp)"
tmp_jp="$(mktemp)"
tmp_cfg="$(mktemp)"
curl_cfg=""
trap 'rm -f "${tmp_main}" "${tmp_jp}" "${tmp_cfg}"; if [ -n "${curl_cfg}" ]; then rm -f "${curl_cfg}"; fi' EXIT

download_sub() {
  local label="$1" url="$2" out="$3" escaped
  info "直连下载${label}（不经过第三方镜像）"
  curl_cfg="$(mktemp)"
  chmod 600 "${curl_cfg}"
  escaped="$(printf '%s' "${url}" | sed 's/\\/\\\\/g; s/"/\\"/g')"
  printf 'url = "%s"\n' "${escaped}" > "${curl_cfg}"
  if ! curl -fL --retry 2 --retry-delay 1 --connect-timeout 15 --max-time 300 \
       --config "${curl_cfg}" -o "${out}"; then
    die "${label}下载失败：请检查链接和网络可达性"
  fi
  rm -f "${curl_cfg}"
  curl_cfg=""

  if ! grep -qE '^[[:space:]]*proxies:' "${out}"; then
    die "${label}内容未找到 proxies 段（如为 base64 v2ray 格式，请先在后台切换为 Clash 格式）"
  fi
}

download_sub "主订阅" "${MAIN_URL}" "${tmp_main}"
download_sub "副订阅" "${JP_URL}" "${tmp_jp}"
unset MAIN_URL JP_URL

install -d "${CONFIG_DIR}/providers"

# 预拉取 geodata 文件（若本机尚无，避免 mihomo -t 因缺少 geosite.dat/ASN.mmdb 报错）
ensure_geo() {
  local fname="$1" url="$2" dest="${CONFIG_DIR}/${fname}"
  if [ ! -s "${dest}" ]; then
    info "缺少 ${fname}，尝试从 jsDelivr 拉取"
    if ! curl -fL --retry 2 --connect-timeout 15 --max-time 120 -o "${dest}" "${url}"; then
      warn "自动拉取 ${fname} 失败，mihomo 启动或校验时可能需联网下载"
      rm -f "${dest}"
    fi
  fi
}

ensure_geo "geoip.dat" "https://testingcf.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@release/geoip.dat"
ensure_geo "geosite.dat" "https://testingcf.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@release/geosite.dat"
ensure_geo "country.mmdb" "https://testingcf.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@release/country.mmdb"
ensure_geo "ASN.mmdb" "https://testingcf.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@release/GeoLite2-ASN.mmdb"

# 先把两个 provider 写入临时校验名，或直接备份旧 provider 后写入
[ -f "${CONFIG_DIR}/providers/main_sub.yaml" ] && cp -a "${CONFIG_DIR}/providers/main_sub.yaml" "${CONFIG_DIR}/providers/main_sub.yaml.bak"
[ -f "${CONFIG_DIR}/providers/jp_sub.yaml" ] && cp -a "${CONFIG_DIR}/providers/jp_sub.yaml" "${CONFIG_DIR}/providers/jp_sub.yaml.bak"

install -m 0600 "${tmp_main}" "${CONFIG_DIR}/providers/main_sub.yaml"
install -m 0600 "${tmp_jp}" "${CONFIG_DIR}/providers/jp_sub.yaml"
fetch_repo_file "config/config.dual-lane-ai.yaml" "${tmp_cfg}"

# 校验完整双车道配置
if ! "${MIHOMO_BIN}" -t -d "${CONFIG_DIR}" -f "${tmp_cfg}"; then
  failed="$(mktemp /tmp/mihomo-dual-lane.failed.XXXXXX.yaml)"
  install -m 0600 "${tmp_cfg}" "${failed}"
  die "配置校验失败（现场保留在 ${failed}，旧 /etc/mihomo/config.yaml 未被覆盖）"
fi

# 备份旧主配置再原子替换
if [ -f "${CONFIG_DIR}/config.yaml" ]; then
  cp -a "${CONFIG_DIR}/config.yaml" "${CONFIG_DIR}/config.yaml.bak"
  info "已备份原配置至 ${CONFIG_DIR}/config.yaml.bak"
fi
install -m 0600 "${tmp_cfg}" "${CONFIG_DIR}/config.yaml"
log "双车道配置已写入 ${CONFIG_DIR}/config.yaml"

if systemctl list-unit-files 2>/dev/null | grep -q '^mihomo.service'; then
  systemctl restart mihomo && log "mihomo 已重启" || warn "重启失败，请查看 journalctl -u mihomo -n 50"
  systemctl is-active --quiet mihomo && log "当前状态：运行中"
else
  info "未安装 systemd 服务，可手动运行：mihomo -d ${CONFIG_DIR} -f ${CONFIG_DIR}/config.yaml"
fi
