import re
import subprocess
import textwrap
import unittest
from pathlib import Path


workflow = (Path(__file__).resolve().parents[2] / ".github/workflows/deploy.yml").read_text()
script = textwrap.dedent(workflow.split("          script: |\n", 1)[1])
script = re.sub(r"\$\{\{[^}]+\}\}", "offline", script)

# 只提供 shell 函数和内建命令，未模拟的程序不能从宿主机 PATH 启动。
stubs = r"""
site_id=$INITIAL
backup_id=$BACKUP
running=$INITIAL
sleep() { :; }
head() { read -r line && echo "$line"; }
curl() {
  echo "probe $running $*" >&2
  case "$*" in
    *:32100/*) [ "$FAULT" != candidate ];;
    *) case "$running" in
         new) [ "$FAULT" = none ];;
         old) [ "$FAULT" != unhealthy ];;
         *) return 1;;
       esac;;
  esac
}
sudo() {
  echo "$*" >&2
  [ "$1" = docker ] || exit 99
  shift
  case "$1" in
    login) read -r token;;
    pull) :;;
    port) echo 127.0.0.1:32100;;
    ps)
      [ "$FAULT" != query ] || return 1
      if [ -z "$running" ]; then
        case "$FAULT" in
          retry) [ "${retry:-1}" != 1 ] || return 1;;
          unknown) return 1;;
        esac
      fi
      case "$*" in
        *label=*) [ "$FAULT" != label_error ] || return 1
          [ "$site_id" = new ] && [ "$label" = "$7" ] || return 0
          echo new;;
        *-rollback*) echo "$backup_id";;
        *) echo "$site_id";;
      esac;;
    stop)
      running=
      case "$FAULT" in HUP|TERM|INT) kill -s "$FAULT" "$$";; esac
      [ "$FAULT" != stop ];;
    rename)
      case "$3" in
        vitepress-site-rollback)
          case "$FAULT" in rename|retry|unknown) return 1;; esac
          backup_id=$2
          site_id=
          [ "$FAULT" != late_rename ];;
        vitepress-site)
          [ "$FAULT" != restore_name ] || return 1
          [ "$backup_id" = "$2" ] && [ -z "$site_id" ] || return 1
          site_id=$2
          backup_id=;;
        *) exit 99;;
      esac;;
    run)
      [ "$4" != vitepress-site-candidate ] || return 0
      [ "$FAULT" != run ] || return 1
      if [ "$FAULT" = foreign ]; then site_id=other; return 1; fi
      [ "$5" = --label ] || exit 99
      label="label=$6"
      if [ "$FAULT" = mismatch ]; then label=label=notehub.deploy=other; fi
      site_id=new
      [ "$FAULT" != partial ] || return 1
      running=new;;
    logs) return 1;;
    rm)
      case "$*" in
        "rm -f vitepress-site-candidate") :;;
        "rm prior") backup_id=;;
        "rm -f new") site_id=; running=;;
        *) exit 99;;
      esac;;
    start)
      case "$FAULT" in HUP|TERM|INT) kill -s TERM "$$";; esac
      [ "$site_id" = "$2" ] || [ "$backup_id" = "$2" ] || return 1
      [ "$FAULT" != start ] || return 1
      running=$2;;
    *) exit 99;;
  esac
}
"""


class Deployment(unittest.TestCase):
    def deploy(self, fault="none", initial="old", backup="", status=1):
        result = subprocess.run(
            ["/bin/sh", "-c", stubs + script],
            env=dict(PATH="/dev/null", INITIAL=initial, BACKUP=backup, FAULT=fault),
            capture_output=True, text=True, timeout=5,
        )
        log = result.stderr + result.stdout
        self.assertEqual(result.returncode, status, log)
        self.assertNotIn("not found", log)
        self.assertNotRegex(log, r"docker rm (?:-f )?(?:old|vitepress-site(?:-rollback)?)\n")
        return log

    def test_release(self):
        self.assertIn("notehub.deploy=${{ github.run_id }}-${{ github.run_attempt }}", workflow)
        self.assertIn("concurrency:\n  group: notehub-production\n  cancel-in-progress: false", workflow)
        self.assertIn("npm run check", workflow)
        log = self.deploy(backup="prior", status=0)
        self.assertIn("127.0.0.1:32100/generated/question-bank/details-00.json", log)
        self.assertIn("docker rm prior", log)
        self.assertIn("docker rename old vitepress-site-rollback", log)
        self.assertIn("probe new", log)
        self.assertNotIn("docker start", log)
        self.assertIn("probe new", self.deploy(initial="", status=0))

    def test_before_switch(self):
        for fault, initial in [("candidate", "old"), ("query", "old"), ("none", ""), ("unhealthy", "old")]:
            with self.subTest(fault=fault):
                log = self.deploy(fault, initial, "prior")
                self.assertNotIn("docker stop", log)
                self.assertNotIn("docker rm prior", log)
                self.assertNotIn("--name vitepress-site ", log)

    def test_rollback(self):
        for fault in ["stop", "rename", "late_rename", "run", "partial", "health"]:
            with self.subTest(fault=fault):
                log = self.deploy(fault)
                self.assertEqual("docker rm -f new" in log, fault in ("partial", "health"))
                self.assertIn("docker start old\nprobe old", log)
                self.assertIn("旧实例已恢复并通过探活", log)

    def test_failed_recovery(self):
        for fault in ["unhealthy", "start", "restore_name"]:
            log = self.deploy(fault)
            self.assertIn("docker start old", log)
            if fault != "start":
                self.assertIn("probe old", log)
            self.assertIn("须人工检查", log)
            self.assertNotIn("旧实例已恢复", log)

    def test_interrupted_switch(self):
        for fault in ["HUP", "TERM", "INT", "retry"]:
            with self.subTest(fault=fault):
                log = self.deploy(fault)
                self.assertEqual(log.count("docker start old"), 1)
                self.assertIn("旧实例已恢复并通过探活", log)
                self.assertNotIn("--name vitepress-site ", log)

    def test_uncertain_ownership(self):
        for fault in ["unknown", "foreign", "label_error", "mismatch"]:
            with self.subTest(fault=fault):
                log = self.deploy(fault)
                after_stop = log.split("docker stop old\n")[1]
                self.assertNotIn("docker rm", after_stop)
                self.assertIn("docker start old", after_stop)
                self.assertIn("须人工检查", log)
                self.assertNotIn("旧实例已恢复", log)

    def test_first_failure(self):
        for fault in ["run", "partial", "health"]:
            log = self.deploy(fault, initial="")
            self.assertEqual("docker rm -f new" in log, fault != "run")
            self.assertNotIn("docker start", log)
            self.assertNotIn("须人工检查", log)


if __name__ == "__main__":
    unittest.main()
