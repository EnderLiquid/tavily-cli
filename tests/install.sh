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
bin=$HOME/.local/bin
exe=$bin/tavily-cli
sh -n scripts/install.sh
sh -n scripts/uninstall.sh

# 登录时先加载 .bashrc，再自行追加安装目录。安装器不应改动这两个文件。
cat > "$HOME/.bash_profile" <<'PROFILE'
. "$HOME/.bashrc"
export PATH="$PATH:$HOME/.local/bin:$HOME/bin"
PROFILE
cp "$HOME/.bashrc" "$root/bashrc.before"
cp "$HOME/.bash_profile" "$root/profile.before"
bash -ec '. "$HOME/.bash_profile"; sh < scripts/install.sh'
bash -ec '. "$HOME/.bash_profile"; test "$PATH" = "$1"' bash "$PATH:$bin:$HOME/bin"
[ -x "$exe" ] && grep -qx '# 1.0.0' "$exe" || exit 1
cmp "$root/bashrc.before" "$HOME/.bashrc"
cmp "$root/profile.before" "$HOME/.bash_profile"

# 相似的目录名不能误判为已配置；同版本重装仍需补上缺失的 PATH。
PATH="${bin}-tools:$PATH" fault=offline TAVILY_CLI_VERSION=v1.0.0 sh scripts/install.sh
[ "$(grep -c '^# >>> tavily-cli >>>' "$HOME/.bashrc")" -eq 1 ]
for issue in offline corrupt; do
    if fault=$issue sh scripts/install.sh --version 2.0.0; then exit 1; fi
    grep -qx '# 1.0.0' "$exe"
done
# 新终端的 PATH 可能来自上次安装。升级应保留原块，卸载才移除。
printf '%s\n' '# more user settings' >> "$HOME/.bashrc"
cp "$HOME/.bashrc" "$root/bashrc.installed"
bash -ec '
    . "$HOME/.bashrc"
    . "$HOME/.bashrc"
    test "$PATH" = "$1"
    sh -s -- --version 2.0.0 < scripts/install.sh
' bash "$bin:$PATH"
grep -qx '# 2.0.0' "$exe"
cmp "$root/bashrc.installed" "$HOME/.bashrc"
printf '%s\n' '# more user settings' >> "$root/bashrc.before"
sh scripts/uninstall.sh
[ ! -e "$exe" ] && [ -f "$HOME/.tavily-cli/config.json" ] || exit 1
cmp "$root/bashrc.before" "$HOME/.bashrc"
cmp "$root/profile.before" "$HOME/.bash_profile"
sh scripts/uninstall.sh --purge
[ ! -d "$HOME/.tavily-cli" ]
[ -f "$TAVILY_CLI_HOME/state.json" ]
