#!/bin/sh
set -eu

fail() { printf 'tavily-cli: %s\n' "$*" >&2; exit 1; }

remove_path() {
    rc=$1
    [ -f "$rc" ] && [ ! -L "$rc" ] && grep -Fqx '# >>> tavily-cli >>>' "$rc" || return 0
    tmp=$(mktemp "$rc.tavily-cli.XXXXXX")
    cp -p "$rc" "$tmp"
    awk '
        $0 == "# >>> tavily-cli >>>" { if (block) exit 1; block=1; next }
        $0 == "# <<< tavily-cli <<<" { if (!block) exit 1; block=0; next }
        !block { print }
        END { if (block) exit 1 }
    ' "$rc" > "$tmp" || fail "Invalid PATH block in $rc"
    mv -f "$tmp" "$rc"
    tmp=
}

main() {
    if [ "$#" -ne 0 ]; then
        [ "$#" -eq 1 ] && [ "$1" = --purge ] || fail 'Usage: uninstall.sh [--purge]'
    fi
    : "${HOME:?HOME must be set}"
    tmp=
    trap 'if [ -n "$tmp" ]; then rm -f "$tmp"; fi' 0
    trap 'exit 1' HUP INT TERM
    for name in .bashrc .bash_profile .zshrc .zprofile .profile; do
        remove_path "$HOME/$name"
    done
    exe=$HOME/.local/bin/tavily-cli
    [ ! -L "$exe" ] || fail "Refusing to remove symlink $exe"
    rm -f "$exe"
    if [ "$#" -eq 1 ]; then
        # 仅清理默认目录中的已知文件，不递归、不使用 TAVILY_CLI_HOME。
        dir=$HOME/.tavily-cli
        [ ! -L "$dir" ] || fail "Refusing to purge symlink $dir"
        for file in "$dir/config.json" "$dir/state.json"; do
            if [ -f "$file" ] && [ ! -L "$file" ]; then rm -f "$file"; fi
        done
        rmdir "$dir" 2>/dev/null || :
    fi
    printf 'tavily-cli uninstalled. Restart your shell to refresh PATH.\n'
}

main "$@"
