#!/usr/bin/env bash
#
# Installs the toolkit for the current user, or removes it again.
#
# It makes symbolic links, except for the Codex role files, which it copies
# because Codex does not load a symlinked one. It never reads or writes settings,
# credentials, memory, or MCP configuration.
#
#   ~/.local/share/agent-toolkit/current  -> this checkout
#   ~/.agents/skills/<name>               -> current/skills/<name>                  (Codex)
#   ~/.codex/agents/<role>.toml           copy of current/adapters/codex/agents/<role>.toml
#   ~/.codex/AGENTS.md                    -> current/AGENTS.md  (only if absent or empty)
#   ~/.claude/skills/<name>               -> current/adapters/claude/skills/<name>
#   ~/.claude/agents/<role>.md            -> current/adapters/claude/agents/<role>.md
#   ~/.claude/CLAUDE.md                   -> current/AGENTS.md  (only if absent or empty)
#
# Safety rules:
#   - Every destination is checked before anything is written. If one exists
#     and is not recorded in the manifest, the installer stops and changes nothing.
#   - Every link and copy it creates is recorded in
#     ~/.local/share/agent-toolkit/manifest. Uninstall removes only links that
#     still point at their recorded target and copies that are unchanged.
#   - A later install removes, by the same rule, what it made earlier and the
#     toolkit no longer has, such as a skill or role that was removed or renamed.
#     Anything changed since is left alone and reported.
#   - The manifest is trusted only for the places this installer writes to. A
#     line that names any other path stops the run.
#   - Each skill and role is linked on its own. A shared folder is never linked
#     as a whole.
#   - Only skills and roles whose names start with kit- are installed, as they
#     are on disk in the checkout. Any other name is skipped with a note. A kit-
#     draft is installed even if Git does not track it, so do not keep one in
#     the clone you install from.
#   - A non-empty CLAUDE.md or AGENTS.md is left alone; the import line to add
#     is printed instead.
#
# Written for the bash 3.2 that macOS ships, so it avoids associative arrays,
# mapfile, and GNU-only options such as readlink -f, mv -T, and tac.

set -euo pipefail

readonly TAB=$'\t'
readonly NL=$'\n'

DRY_RUN=0
UNINSTALL=0
TOOL=both

usage() {
  cat <<'EOF'
Usage: install.sh [--tool claude|codex|both] [--dry-run] [--uninstall]

Links the shared skills, roles, and rules from this checkout into the Claude
Code and Codex folders in your home directory. It makes symbolic links, and
copies the Codex role files because Codex does not load linked ones. Run it
again after you pull a change that adds, removes, or renames a skill or role,
or changes a Codex role file. It also removes the links and copies of skills
and roles that the toolkit no longer has. It installs only skills and roles
whose names start with kit-, as they are on disk, and skips any other name.

Options:
  --tool NAME   Set up claude, codex, or both (default: both).
  --dry-run     Show what would change and write nothing.
  --uninstall   Remove the links and copies this installer made.
  -h, --help    Show this help.

Every link and copy is recorded in ~/.local/share/agent-toolkit/manifest. The
installer supports only the default folders and stops if CLAUDE_CONFIG_DIR or
CODEX_HOME points anywhere else.
EOF
  return 0
}

say() {
  printf '%s\n' "$*"
}

die() {
  printf 'install.sh: %s\n' "$*" >&2
  exit 1
}

usage_error() {
  printf 'install.sh: %s\n\n' "$1" >&2
  usage >&2
  exit 2
}

# Prints a path with the home directory shortened to ~.
show() {
  local path=$1
  if [[ $path == "$HOME"/* ]]; then
    # shellcheck disable=SC2088 # The tilde is printed on purpose, not expanded.
    printf '%s%s' '~/' "${path#"$HOME"/}"
  else
    printf '%s' "$path"
  fi
}

wants() {
  local tool=$1
  [[ $TOOL == both || $TOOL == "$tool" ]]
}

parse_args() {
  while [[ $# -gt 0 ]]; do
    case $1 in
      --dry-run) DRY_RUN=1 ;;
      --uninstall) UNINSTALL=1 ;;
      --tool)
        [[ $# -ge 2 ]] || usage_error '--tool needs a value'
        TOOL=$2
        shift
        ;;
      --tool=*) TOOL=${1#--tool=} ;;
      -h | --help)
        usage
        exit 0
        ;;
      *) usage_error "unknown option: $1" ;;
    esac
    shift
  done
  case $TOOL in
    claude | codex | both) ;;
    *) usage_error "--tool must be claude, codex, or both (got: $TOOL)" ;;
  esac
  return 0
}

# The installer writes Claude Code files only to ~/.claude, and Codex files only
# to ~/.codex and ~/.agents/skills, so a client that reads another configuration
# folder would not see them.
reject_custom_dir() {
  local variable=$1 value=$2 default=$3
  [[ -n $value ]] || return 0
  while [[ $value == */ && ${#value} -gt 1 ]]; do
    value=${value%/}
  done
  [[ $value == "$default" ]] ||
    die "$variable is set to ${2}, but only the default $(show "$default") is supported. Unset $variable and run the installer again."
}

check_environment() {
  [[ -n ${HOME:-} ]] || die 'HOME is not set'
  [[ $HOME == /* ]] || die "HOME must be an absolute path (got: $HOME)"
  [[ -d $HOME ]] || die "HOME is not a directory: $HOME"
  HOME=${HOME%/}
  [[ -n $HOME ]] || die 'HOME must not be the root directory'
  [[ $HOME != *"$TAB"* && $HOME != *"$NL"* ]] || die 'HOME must not contain a tab or a newline'

  if wants claude; then
    reject_custom_dir CLAUDE_CONFIG_DIR "${CLAUDE_CONFIG_DIR:-}" "$HOME/.claude"
  fi
  if wants codex; then
    reject_custom_dir CODEX_HOME "${CODEX_HOME:-}" "$HOME/.codex"
  fi

  DATA_DIR=$HOME/.local/share/agent-toolkit
  CURRENT=$DATA_DIR/current
  MANIFEST=$DATA_DIR/manifest
  if [[ -e $DATA_DIR && ! -d $DATA_DIR ]]; then
    die "$(show "$DATA_DIR") exists and is not a directory"
  fi
  return 0
}

# CHECKOUT is the physical path of the directory this script lives in. It
# follows a symlinked script without readlink -f, which BSD lacks.
locate_checkout() {
  local script=${BASH_SOURCE[0]} script_dir
  while [[ -L $script ]]; do
    script_dir=$(cd -P -- "$(dirname -- "$script")" && pwd -P)
    script=$(readlink "$script")
    [[ $script == /* ]] || script=$script_dir/$script
  done
  CHECKOUT=$(cd -P -- "$(dirname -- "$script")" && pwd -P)
  return 0
}

check_checkout() {
  local needed
  [[ $CHECKOUT != *"$TAB"* && $CHECKOUT != *"$NL"* ]] ||
    die 'the checkout path must not contain a tab or a newline'
  for needed in AGENTS.md skills adapters/claude/skills adapters/claude/agents adapters/codex/agents; do
    [[ -e $CHECKOUT/$needed ]] ||
      die "$CHECKOUT does not look like a toolkit checkout: $needed is missing"
  done
  return 0
}

# --- manifest ---------------------------------------------------------------
# One line per entry: tool, destination, value, separated by tabs. The tool is
# claude, codex, or shared. The value is a link's target, or copy:<crc>:<bytes>
# for a copied file. Lines are only ever appended, so the last line for a
# destination is the one that counts. EFFECTIVE is that snapshot.

# Prints what the manifest records for a copied file: its checksum and size.
checksum() {
  local sum
  sum=$(cksum <"$1")
  printf 'copy:%s' "${sum// /:}"
  return 0
}

# The file in this checkout that a path under current stands for.
source_of() {
  printf '%s%s' "$CHECKOUT" "${1#"$CURRENT"}"
  return 0
}

load_manifest() {
  local bad
  : >"$EFFECTIVE"
  [[ -f $MANIFEST ]] || return 0
  # Install and uninstall delete what the manifest names, so a destination is
  # accepted only at a place this installer writes to: its own tool's folder,
  # and one plain file or folder name below it. That rules out other paths under
  # the home folder, a nested path, and a ".." or empty part.
  bad=$(HOME_DIR=$HOME LC_ALL=C awk -F'\t' '
    function leaf(rest, folder,    name) {
      if (index(rest, folder "/") != 1) return ""
      name = substr(rest, length(folder) + 2)
      if (name ~ /^[A-Za-z0-9_][A-Za-z0-9._-]*$/) return name
      return ""
    }
    function known(tool, rest,    name) {
      if (tool == "shared") {
        if (rest == "/.local/share/agent-toolkit/current") return 1
        return 0
      }
      if (tool == "claude") {
        if (rest == "/.claude/CLAUDE.md") return 1
        if (leaf(rest, "/.claude/skills") != "") return 1
        name = leaf(rest, "/.claude/agents")
        if (name ~ /[.]md$/) return 1
        return 0
      }
      if (rest == "/.codex/AGENTS.md") return 1
      if (leaf(rest, "/.agents/skills") != "") return 1
      name = leaf(rest, "/.codex/agents")
      if (name ~ /[.]toml$/) return 1
      return 0
    }
    BEGIN { home = ENVIRON["HOME_DIR"] }
    NF != 3 || $1 !~ /^(claude|codex|shared)$/ || $2 == "" || $3 == "" ||
    index($2, home "/") != 1 || !known($1, substr($2, length(home) + 1)) { print NR; exit }
  ' "$MANIFEST")
  [[ -z $bad ]] || die "$(show "$MANIFEST") is malformed (line $bad). Fix or remove it, then run the installer again."
  awk -F'\t' 'NR == FNR { last[$2] = NR; next } last[$2] == FNR' "$MANIFEST" "$MANIFEST" >"$EFFECTIVE"
  return 0
}

# Sets M_TOOL and M_TARGET from the manifest entry for a destination.
manifest_lookup() {
  local dest=$1 tool entry_dest target found=1
  M_TOOL=''
  M_TARGET=''
  while IFS=$'\t' read -r tool entry_dest target; do
    if [[ $entry_dest == "$dest" ]]; then
      M_TOOL=$tool
      M_TARGET=$target
      found=0
    fi
  done <"$EFFECTIVE"
  return "$found"
}

# --- plan -------------------------------------------------------------------
# A plan row is: tool, mode, destination, target. Mode "hard" must be linked.
# Mode "soft" is linked only when the destination is absent or empty. Mode
# "copy" must be a copy of the target.

add_row() {
  printf '%s\t%s\t%s\t%s\n' "$1" "$2" "$3" "$4" >>"$PLAN"
}

check_name() {
  local name=$1
  case $name in
    *[!A-Za-z0-9._-]* | -* | .*) die "unsupported name in the toolkit: $name" ;;
  esac
  return 0
}

# True when current already resolves to this checkout, for instance because the
# repository was cloned straight into place. Then there is nothing to link.
current_is_checkout() {
  local resolved
  [[ -d $CURRENT ]] || return 1
  resolved=$(cd -P -- "$CURRENT" && pwd -P) || return 1
  [[ $resolved == "$CHECKOUT" ]]
}

# True for a name that starts with kit-, as every skill and role of the toolkit
# does. Anything else in the checkout is not the toolkit's, for example a draft,
# so it stays out of the plan and a note names it. An earlier install of such a
# name is removed like any other entry the toolkit no longer has.
toolkit_name() {
  local path=${1%/} name=$2
  [[ $name == kit-* ]] && return 0
  say "Skipped ${path#"$CHECKOUT"/}: the name does not start with kit-."
  return 1
}

build_plan() {
  local path name
  : >"$PLAN"

  if ! current_is_checkout; then
    add_row shared hard "$CURRENT" "$CHECKOUT"
  fi

  if wants claude; then
    for path in "$CHECKOUT"/adapters/claude/skills/*/; do
      [[ -f $path/SKILL.md ]] || continue
      name=${path%/}
      name=${name##*/}
      toolkit_name "$path" "$name" || continue
      check_name "$name"
      add_row claude hard "$HOME/.claude/skills/$name" "$CURRENT/adapters/claude/skills/$name"
    done
    for path in "$CHECKOUT"/adapters/claude/agents/*.md; do
      [[ -f $path ]] || continue
      name=${path##*/}
      toolkit_name "$path" "$name" || continue
      check_name "$name"
      add_row claude hard "$HOME/.claude/agents/$name" "$CURRENT/adapters/claude/agents/$name"
    done
    add_row claude soft "$HOME/.claude/CLAUDE.md" "$CURRENT/AGENTS.md"
  fi

  if wants codex; then
    for path in "$CHECKOUT"/skills/*/; do
      [[ -f $path/SKILL.md ]] || continue
      name=${path%/}
      name=${name##*/}
      toolkit_name "$path" "$name" || continue
      check_name "$name"
      add_row codex hard "$HOME/.agents/skills/$name" "$CURRENT/skills/$name"
    done
    for path in "$CHECKOUT"/adapters/codex/agents/*.toml; do
      [[ -f $path ]] || continue
      name=${path##*/}
      toolkit_name "$path" "$name" || continue
      check_name "$name"
      # Codex does not load a symlinked role file.
      add_row codex copy "$HOME/.codex/agents/$name" "$CURRENT/adapters/codex/agents/$name"
    done
    add_row codex soft "$HOME/.codex/AGENTS.md" "$CURRENT/AGENTS.md"
  fi
  return 0
}

# True when a destination is the toolkit's own role file rather than a copy,
# for example because ~/.codex/agents was turned into a link to the checkout.
is_toolkit_file() {
  local name=${1##*/}
  [[ $1 -ef $CURRENT/adapters/codex/agents/$name || $1 -ef $CHECKOUT/adapters/codex/agents/$name ]]
}

# The copy-mode half of classify. A link that an earlier install made is
# replaced, and so is a copy that nobody has edited since it was written. A copy
# that already matches the source but not the recorded checksum, because its
# edit was moved into the checkout, is copied again so the manifest records it.
classify_copy() {
  local dest=$1 target=$2 found_target
  if [[ -L $dest ]]; then
    found_target=$(readlink "$dest")
    if ! manifest_lookup "$dest"; then
      ACTION=conflict
      NOTE="already exists (a link to $found_target) and is not in the manifest"
    elif [[ $found_target == "$M_TARGET" || $found_target == "$target" ]]; then
      ACTION=replace
    else
      ACTION=conflict
      NOTE="is recorded in the manifest, but now points at $found_target"
    fi
  elif [[ -e $dest ]]; then
    if is_toolkit_file "$dest"; then
      ACTION=conflict
      NOTE="is the toolkit's own file, because a folder on its path links into the toolkit folder"
    elif ! manifest_lookup "$dest"; then
      ACTION=conflict
      NOTE='already exists and is not in the manifest'
    elif [[ ! -f $dest || $M_TARGET != copy:* ]]; then
      ACTION=conflict
      NOTE='is recorded in the manifest, but is not the file the installer wrote'
    elif cmp -s -- "$(source_of "$target")" "$dest"; then
      if [[ $(checksum "$dest") == "$M_TARGET" ]]; then
        ACTION=same
      else
        ACTION=replace
      fi
    elif [[ $(checksum "$dest") == "$M_TARGET" ]]; then
      ACTION=replace
    else
      ACTION=conflict
      NOTE='was edited after the installer copied it'
    fi
  else
    ACTION=create
  fi
  return 0
}

# Decides what to do with one destination. Sets ACTION to one of: create, same,
# replace, replace-empty, skip, conflict. NOTE explains a conflict.
classify() {
  local mode=$1 dest=$2 target=$3 found_target
  ACTION=''
  NOTE=''
  if [[ $mode == copy ]]; then
    classify_copy "$dest" "$target"
    return 0
  fi
  if [[ -L $dest ]]; then
    found_target=$(readlink "$dest")
    if manifest_lookup "$dest" && [[ $found_target == "$M_TARGET" ]]; then
      if [[ $M_TARGET == "$target" ]]; then
        ACTION=same
      else
        ACTION=replace
      fi
    elif [[ $mode == soft ]]; then
      ACTION=skip
    elif [[ -n $M_TOOL ]]; then
      ACTION=conflict
      NOTE="is recorded in the manifest, but now points at $found_target"
    else
      ACTION=conflict
      NOTE="already exists (a link to $found_target) and is not in the manifest"
    fi
  elif [[ -e $dest ]]; then
    if [[ $mode == soft ]]; then
      if [[ -f $dest && ! -s $dest ]] && ! manifest_lookup "$dest"; then
        ACTION=replace-empty
      else
        ACTION=skip
      fi
    elif manifest_lookup "$dest"; then
      ACTION=conflict
      NOTE='is recorded in the manifest, but is no longer a link'
    else
      ACTION=conflict
      NOTE='already exists and is not in the manifest'
    fi
  else
    ACTION=create
  fi
  return 0
}

# Sets PHYSICAL to the real path of a directory that may not exist yet, by
# resolving the nearest existing ancestor. Fails if something that is not a
# directory is in the way. The last answer is kept, because neighbouring
# destinations share a folder.
physical_dir() {
  local dir=$1 rest=''
  if [[ $dir == "${PHYSICAL_ASKED:-}" ]]; then
    PHYSICAL=$PHYSICAL_ANSWER
    NOTE=$PHYSICAL_NOTE
    return "$PHYSICAL_STATUS"
  fi
  PHYSICAL_ASKED=$dir
  PHYSICAL_ANSWER=''
  PHYSICAL_STATUS=0
  PHYSICAL_NOTE=''
  while [[ ! -d $dir ]]; do
    if [[ -e $dir || -L $dir ]]; then
      PHYSICAL_NOTE="$(show "$dir") exists and is not a directory, so it cannot hold links"
      PHYSICAL_STATUS=1
      break
    fi
    rest=/${dir##*/}$rest
    dir=${dir%/*}
  done
  if [[ $PHYSICAL_STATUS == 0 ]]; then
    PHYSICAL_ANSWER="$(cd -P -- "$dir" && pwd -P)$rest"
  fi
  PHYSICAL=$PHYSICAL_ANSWER
  NOTE=$PHYSICAL_NOTE
  return "$PHYSICAL_STATUS"
}

# Checks every destination and writes the actions to ACTIONS. Stops with
# nothing written when any destination is blocked.
preflight() {
  local tool mode dest target path duplicates
  : >"$ACTIONS"
  : >"$CONFLICTS"
  : >"$TMP/physical"

  while IFS=$'\t' read -r tool mode dest target; do
    if ! physical_dir "${dest%/*}"; then
      printf '%s\n' "$NOTE" >>"$CONFLICTS"
      continue
    fi
    printf '%s/%s\n' "$PHYSICAL" "${dest##*/}" >>"$TMP/physical"
    classify "$mode" "$dest" "$target"
    if [[ $ACTION == conflict ]]; then
      printf '%s: %s\n' "$(show "$dest")" "$NOTE" >>"$CONFLICTS"
    else
      printf '%s\t%s\t%s\t%s\t%s\n' "$ACTION" "$tool" "$mode" "$dest" "$target" >>"$ACTIONS"
    fi
  done <"$PLAN"

  # Two links that land in the same real folder would collide, for example when
  # ~/.claude/skills and ~/.agents/skills are the same folder.
  duplicates=$(LC_ALL=C sort "$TMP/physical" | uniq -d)
  if [[ -n $duplicates ]]; then
    while IFS= read -r path; do
      printf '%s: more than one entry would write here, because two folders are the same folder\n' "$path" >>"$CONFLICTS"
    done <<<"$duplicates"
  fi

  if [[ -s $CONFLICTS ]]; then
    printf 'install.sh: nothing was changed. These destinations block the install:\n' >&2
    LC_ALL=C sort -u "$CONFLICTS" | sed 's/^/  /' >&2
    printf 'Move or remove them, then run the installer again.\n' >&2
    exit 1
  fi
  return 0
}

# Records the entry first, then links it, so a failure part-way leaves nothing
# in place that the manifest does not know about.
link_entry() {
  local action=$1 tool=$2 dest=$3 target=$4 verb
  case $action in
    create) verb='link' ;;
    replace) verb=relink ;;
    *) verb='replace the empty file with a link' ;;
  esac
  if [[ $DRY_RUN == 1 ]]; then
    say "would $verb: $(show "$dest") -> $(show "$target")"
    return 0
  fi
  [[ -d ${dest%/*} ]] || mkdir -p -- "${dest%/*}"
  printf '%s\t%s\t%s\n' "$tool" "$dest" "$target" >>"$MANIFEST"
  if [[ $action != create ]]; then
    rm -- "$dest"
  fi
  # -n keeps ln from creating the link inside a directory that dest points at.
  ln -sn -- "$target" "$dest"
  say "$verb: $(show "$dest") -> $(show "$target")"
  return 0
}

# Records the entry first, like link_entry. A link is removed before the copy,
# because cp would otherwise write through it into the checkout.
copy_entry() {
  local action=$1 tool=$2 dest=$3 target=$4 source verb
  source=$(source_of "$target")
  case $action in
    create) verb=copy ;;
    *) verb=recopy ;;
  esac
  if [[ $DRY_RUN == 1 ]]; then
    say "would $verb: $(show "$dest") <- $(show "$target")"
    return 0
  fi
  [[ -d ${dest%/*} ]] || mkdir -p -- "${dest%/*}"
  printf '%s\t%s\t%s\n' "$tool" "$dest" "$(checksum "$source")" >>"$MANIFEST"
  if [[ -L $dest ]]; then
    rm -- "$dest"
  fi
  cp -- "$source" "$dest"
  say "$verb: $(show "$dest") <- $(show "$target")"
  return 0
}

# Creates or replaces one destination, as a link or as a copy.
write_entry() {
  local action=$1 tool=$2 mode=$3 dest=$4 target=$5
  if [[ $mode == copy ]]; then
    copy_entry "$action" "$tool" "$dest" "$target"
  else
    link_entry "$action" "$tool" "$dest" "$target"
  fi
  return 0
}

print_hint() {
  local tool=$1 dest=$2
  say "Left alone: $(show "$dest") already exists."
  case $tool in
    claude)
      say '  To load the shared rules in Claude Code, add this line to it:'
      say '    @~/.local/share/agent-toolkit/current/AGENTS.md'
      ;;
    *)
      say '  Codex has no import syntax. Add a line that tells it to read the shared rules:'
      say '    Read ~/.local/share/agent-toolkit/current/AGENTS.md and follow it.'
      ;;
  esac
  return 0
}

apply_plan() {
  local action tool mode dest target made=0 relinked=0 present=0
  : >"$TMP/hints"
  if [[ $DRY_RUN != 1 ]]; then
    mkdir -p -- "$DATA_DIR"
  fi

  while IFS=$'\t' read -r action tool mode dest target; do
    case $action in
      same) present=$((present + 1)) ;;
      skip) printf '%s\t%s\n' "$tool" "$dest" >>"$TMP/hints" ;;
      create)
        write_entry "$action" "$tool" "$mode" "$dest" "$target"
        made=$((made + 1))
        ;;
      *)
        write_entry "$action" "$tool" "$mode" "$dest" "$target"
        relinked=$((relinked + 1))
        ;;
    esac
  done <"$ACTIONS"

  while IFS=$'\t' read -r tool dest; do
    print_hint "$tool" "$dest"
  done <"$TMP/hints"

  if [[ $DRY_RUN == 1 ]]; then
    say "Dry run, nothing was changed. $made would be created, $relinked replaced, $present already in place, $REMOVED would be removed, $LEFT left alone."
  else
    say "Done. $made created, $relinked replaced, $present already in place, $REMOVED removed, $LEFT left alone."
  fi
  return 0
}

run_install() {
  REMOVED=0 LEFT=0 GONE=0
  check_checkout
  build_plan
  preflight
  prune_obsolete
  apply_plan
  return 0
}

# --- uninstall --------------------------------------------------------------

# True when an entry belongs to this run: its own tool, or the shared current
# link once no other tool's entries remain.
selected() {
  local tool=$1
  if [[ $tool == shared ]]; then
    [[ $REMOVE_SHARED == 1 ]]
  else
    wants "$tool"
  fi
}

# The optional third argument is added to what is printed, to say why it runs.
remove_entry() {
  local dest=$1 target=$2 why=${3:-} ours=0 reason='no longer points at its recorded target'
  if [[ $target == copy:* ]]; then
    reason='was changed after the installer copied it'
    if is_toolkit_file "$dest"; then
      reason="is the toolkit's own file, not a copy"
    elif [[ ! -L $dest && -f $dest && $(checksum "$dest") == "$target" ]]; then
      ours=1
    fi
  elif [[ -L $dest && $(readlink "$dest") == "$target" ]]; then
    ours=1
  fi
  if [[ $ours == 1 ]]; then
    if [[ $DRY_RUN == 1 ]]; then
      say "would remove: $(show "$dest")$why"
    else
      rm -- "$dest"
      say "remove: $(show "$dest")$why"
    fi
    REMOVED=$((REMOVED + 1))
  elif [[ -e $dest || -L $dest ]]; then
    say "Left alone: $(show "$dest") $reason$why."
    LEFT=$((LEFT + 1))
  else
    GONE=$((GONE + 1))
  fi
  return 0
}

# --- prune ------------------------------------------------------------------

# Removes what an earlier install made and the toolkit no longer has, for
# example after a skill or role was removed or renamed there. An entry counts
# when its tool is selected and its destination is not in the plan. The shared
# current link never counts: a plan without it only means that current already
# is this checkout. Each entry goes through remove_entry, the check that
# uninstall uses, so a link is removed only while it still points at its
# recorded target, and a copy only while it is unchanged. Anything else stays
# and is reported. The files go first and the manifest is rewritten after, so an
# interrupted run leaves records of files that are gone, never files that no
# record names. Every record found here is then dropped, including those of
# files that were already gone or were left alone, which are no longer ours.
prune_obsolete() {
  local tool dest target
  awk -F'\t' -v tool="$TOOL" '
    NR == FNR { planned[$3] = 1; next }
    $1 != "shared" && (tool == "both" || $1 == tool) && !($2 in planned)
  ' "$PLAN" "$EFFECTIVE" >"$TMP/obsolete"
  [[ -s $TMP/obsolete ]] || return 0

  while IFS=$'\t' read -r tool dest target; do
    remove_entry "$dest" "$target" ' (no longer in the toolkit)'
  done <"$TMP/obsolete"

  if [[ $DRY_RUN != 1 ]]; then
    awk -F'\t' 'NR == FNR { obsolete[$2] = 1; next } !($2 in obsolete)' "$TMP/obsolete" "$MANIFEST" >"$MANIFEST.new"
    mv -- "$MANIFEST.new" "$MANIFEST"
  fi
  return 0
}

run_uninstall() {
  local tool dest target others=0 pass
  REMOVED=0 LEFT=0 GONE=0
  if [[ ! -s $EFFECTIVE ]]; then
    say "Nothing to uninstall: $(show "$MANIFEST") has no entries."
    return 0
  fi

  while IFS=$'\t' read -r tool dest target; do
    if [[ $tool != shared ]] && ! wants "$tool"; then
      others=$((others + 1))
    fi
  done <"$EFFECTIVE"
  REMOVE_SHARED=0
  if [[ $others == 0 ]]; then
    REMOVE_SHARED=1
  fi

  : >"$TMP/kept"
  # Tool links first, so the current link goes last.
  for pass in tools shared; do
    while IFS=$'\t' read -r tool dest target; do
      if [[ $pass == tools && $tool == shared ]] || [[ $pass == shared && $tool != shared ]]; then
        continue
      fi
      if selected "$tool"; then
        remove_entry "$dest" "$target"
      else
        printf '%s\t%s\t%s\n' "$tool" "$dest" "$target" >>"$TMP/kept"
      fi
    done <"$EFFECTIVE"
  done

  if [[ $DRY_RUN == 1 ]]; then
    say "Dry run, nothing was changed. $REMOVED would be removed, $LEFT left alone, $GONE already gone."
    return 0
  fi

  if [[ -s $TMP/kept ]]; then
    cat "$TMP/kept" >"$MANIFEST.new"
    mv -- "$MANIFEST.new" "$MANIFEST"
  else
    rm -f -- "$MANIFEST"
    rmdir -- "$DATA_DIR" 2>/dev/null || true
  fi
  say "Done. $REMOVED removed, $LEFT left alone, $GONE already gone."
  return 0
}

main() {
  parse_args "$@"
  check_environment
  locate_checkout

  TMP=$(mktemp -d)
  trap 'rm -rf -- "$TMP"' EXIT
  PLAN=$TMP/plan
  ACTIONS=$TMP/actions
  CONFLICTS=$TMP/conflicts
  EFFECTIVE=$TMP/manifest

  load_manifest
  if [[ $UNINSTALL == 1 ]]; then
    run_uninstall
  else
    run_install
  fi
  return 0
}

main "$@"
