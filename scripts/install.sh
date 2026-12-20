#!/bin/sh
set -eu

fail() { printf 'tavily-cli: %s\n' "$*" >&2; exit 1; }
fetch() { curl -fsSL --proto '=https' --proto-redir '=https' --connect-timeout 15 "$@"; }

checksum() {
    if command -v sha256sum >/dev/null 2>&1; then
        line=$(sha256sum < "$1") || return 1
    else
        line=$(shasum -a 256 < "$1") || return 1
    fi
    printf '%s\n' "${line%% *}"
}

# 只替换标记之间的内容；保留原文件权限，标记不配对时不写回。
add_path() {
    rc=$1
    if [ -L "$rc" ]; then
        printf 'Skipping symlink %s; add %s to PATH manually.\n' "$rc" "$bin" >&2
        return
    fi
    [ ! -e "$rc" ] || [ -f "$rc" ] || fail "Cannot edit $rc"
    tmp=$(mktemp "$rc.tavily-cli.XXXXXX")
    if [ -f "$rc" ]; then
        cp -p "$rc" "$tmp"
        awk '
            $0 == "# >>> tavily-cli >>>" { if (block) exit 1; block=1; next }
            $0 == "# <<< tavily-cli <<<" { if (!block) exit 1; block=0; next }
            !block { print }
            END { if (block) exit 1 }
        ' "$rc" > "$tmp" || fail "Invalid PATH block in $rc"
    fi
    cat >> "$tmp" <<'PATH_BLOCK'
# >>> tavily-cli >>>
case ":$PATH:" in
    *":$HOME/.local/bin:"*|*":$HOME/.local/bin/:"*) ;;
    *) export PATH="$HOME/.local/bin:$PATH" ;;
esac
# <<< tavily-cli <<<
PATH_BLOCK
    if cmp -s "$rc" "$tmp"; then
        rm -f "$tmp"
    else
        mv -f "$tmp" "$rc"
    fi
    tmp=
}

main() {
    version=${TAVILY_CLI_VERSION:-}
    if [ "$#" -ne 0 ]; then
        [ "$#" -eq 2 ] && [ "$1" = --version ] && [ -n "$2" ] || fail 'Usage: install.sh [--version X.Y.Z]'
        version=$2
    fi
    case $(uname -s)-$(uname -m) in
        Darwin-arm64) platform=darwin-arm64 ;;
        Darwin-x86_64) platform=darwin-x64 ;;
        Linux-x86_64)
            case $(getconf GNU_LIBC_VERSION 2>/dev/null || :) in
                glibc*) platform=linux-x64 ;;
                *) fail 'Linux x64 requires glibc; Alpine/musl is not supported.' ;;
            esac ;;
        *) fail 'Supported platforms: Linux x64 (glibc), macOS arm64 or x64.' ;;
    esac
    : "${HOME:?HOME must be set}"
    bin=$HOME/.local/bin
    exe=$bin/tavily-cli
    [ ! -L "$exe" ] && [ ! -d "$exe" ] || fail "Refusing to replace $exe"
    repo=EnderLiquid/tavily-cli
    if [ -z "$version" ]; then
        info=$(fetch "https://api.github.com/repos/$repo/releases/latest")
        version=$(printf '%s\n' "$info" | awk -F '"' '{for(i=2;i<=NF;i+=2) if ($i=="tag_name") {print $(i+2); exit}}')
    fi
    version=${version#v}
    case $version in *[!0-9.]*) fail 'Invalid release version' ;; esac
    printf '%s\n' "$version" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+$' || fail 'Expected version X.Y.Z'
    asset=tavily-cli-$version-$platform
    base=https://github.com/$repo/releases/download/v$version
    sums=$(fetch "$base/SHA256SUMS.txt")
    expected=$(printf '%s\n' "$sums" | awk -v name="$asset" '$2==name {print $1}')
    case $expected in *[!0-9a-f]*) fail "Invalid SHA-256 for $asset" ;; esac
    [ "${#expected}" -eq 64 ] || fail "Missing SHA-256 for $asset"

    tmp=
    trap 'if [ -n "$tmp" ]; then rm -f "$tmp"; fi' 0
    trap 'exit 1' HUP INT TERM
    if [ -f "$exe" ] && [ "$(checksum "$exe")" = "$expected" ]; then
        [ -x "$exe" ] || chmod u+x "$exe"
    else
        mkdir -p "$bin"
        tmp=$(mktemp "$bin/.tavily-cli.XXXXXX")
        fetch -o "$tmp" "$base/$asset"
        [ "$(checksum "$tmp")" = "$expected" ] || fail "SHA-256 mismatch: $asset"
        chmod u+x "$tmp"
        mv -f "$tmp" "$exe"
        tmp=
    fi

    printf 'tavily-cli %s: %s\n' "$version" "$exe"
    # 目录可能由系统或上次安装加入 PATH。已生效时不改动任何启动文件。
    case ":$PATH:" in
        *":$bin:"*|*":$bin/:"*) return 0 ;;
    esac
    case ${SHELL:-} in
        */zsh) add_path "$HOME/.zshrc"; if [ -f "$HOME/.zprofile" ]; then add_path "$HOME/.zprofile"; fi ;;
        */bash) add_path "$HOME/.bashrc"; if [ -f "$HOME/.bash_profile" ]; then add_path "$HOME/.bash_profile"; fi ;;
        *) add_path "$HOME/.profile" ;;
    esac
    printf 'Restart your shell to refresh PATH.\n'
}

main "$@"
