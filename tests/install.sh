#!/bin/sh
set -eu

# 只给安装器替换下载源，不访问网络，也不使用当前用户的配置。
mkdir -p .agents/temp
root=$(mktemp -d "$PWD/.agents/temp/install-sh.XXXXXX")
export HOME="$root/test home" SHELL=/bin/bash TAVILY_CLI_HOME="$root/other"
export PATH="$root:$PATH"
unset TAVILY_CLI_VERSION
mkdir -p "$HOME/.tavily-cli" "$TAVILY_CLI_HOME"
printf '%s\n' '# user settings' > "$HOME/.bashrc"
touch "$HOME/.tavily-cli/config.json" "$HOME/.tavily-cli/state.json" "$TAVILY_CLI_HOME/state.json"

case $(uname -s) in
    Darwin) platform=darwin-$(uname -m); [ "$platform" != darwin-x86_64 ] || platform=darwin-x64 ;;
    Linux) platform=linux-x64 ;;
    MINGW*|MSYS*)
        platform=linux-x64
        cat > "$root/uname" <<'UNAME'
#!/bin/sh
if [ "$1" = -s ]; then echo Linux; else echo x86_64; fi
UNAME
        printf '%s\n' '#!/bin/sh' 'echo glibc' > "$root/getconf"
        chmod +x "$root/uname" "$root/getconf" ;;
esac
export platform
cat > "$root/curl" <<'MOCK'
#!/bin/sh
set -eu
while [ "$#" -gt 1 ]; do
    if [ "$1" = -o ]; then shift; out=$1; fi
    shift
done
case $1 in
    https://api.github.com/repos/EnderLiquid/tavily-cli/releases/latest) echo '{"tag_name":"v1.0.0"}'; exit 0 ;;
    https://github.com/EnderLiquid/tavily-cli/releases/download/v*) ;;
    *) exit 2 ;;
esac
version=${1%/*}
version=${version##*/v}
asset=tavily-cli-$version-$platform
payload() { printf '#!/bin/sh\n# %s\n' "$version"; }
case ${1##*/} in
    SHA256SUMS.txt)
        if command -v sha256sum >/dev/null; then sum=$(payload | sha256sum); else sum=$(payload | shasum -a 256); fi
        printf '%s  %s\n' "${sum%% *}" "$asset" ;;
    "$asset")
        case ${fault:-} in
            offline) exit 22 ;;
            corrupt) echo broken > "$out" ;;
            *) payload > "$out" ;;
        esac ;;
    *) exit 2 ;;
esac
MOCK
chmod +x "$root/curl"
exe=$HOME/.local/bin/tavily-cli
sh -n scripts/install.sh
sh -n scripts/uninstall.sh
sh < scripts/install.sh
[ -x "$exe" ] && grep -qx '# 1.0.0' "$exe" || exit 1
fault=offline TAVILY_CLI_VERSION=v1.0.0 sh scripts/install.sh
[ "$(grep -c '^# >>> tavily-cli >>>' "$HOME/.bashrc")" -eq 1 ]
for issue in offline corrupt; do
    if fault=$issue sh scripts/install.sh --version 2.0.0; then exit 1; fi
    grep -qx '# 1.0.0' "$exe"
done
sh -s -- --version 2.0.0 < scripts/install.sh
grep -qx '# 2.0.0' "$exe"
sh scripts/uninstall.sh
[ ! -e "$exe" ] && [ -f "$HOME/.tavily-cli/config.json" ] || exit 1
[ "$(wc -l < "$HOME/.bashrc")" -eq 1 ] && grep -qx '# user settings' "$HOME/.bashrc" || exit 1
sh scripts/uninstall.sh --purge
[ ! -d "$HOME/.tavily-cli" ]
[ -f "$TAVILY_CLI_HOME/state.json" ]
