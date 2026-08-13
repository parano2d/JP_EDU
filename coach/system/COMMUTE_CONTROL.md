# 퇴근모드·종료명령 제어 설계

## 상태 전이

```text
일반 상태
  → 퇴근모드
  → 학습 파일 안정성·무결성 검사
  → Windows 전원·종료 권한·프로세스 검사
  → [문제 있음] 연구원님 승인 아래 정리 후 재검사
  → [문제 없음] 절전 방지 가드 시작
  → Windows 잠금 예약
  → 모니터 전원 끄기
  → 모바일 Remote 텍스트 작업 또는 원격 상태 확인
  → 종료명령
  → 최종 저장·체크포인트 완료
  → 종료 티켓 발급·해시 재검증
  → 2분 후 강제 종료 예약
  → 종료취소 가능
```

## 안전 경계

- 전원 계획을 영구 변경하지 않는다.
- 절전 방지는 `SetThreadExecutionState(ES_SYSTEM_REQUIRED)`를 유지하는 사용자 프로세스로 구현한다. 디스플레이 절전은 막지 않는다.
- 설치된 제어 스크립트는 학습 작업 폴더 밖인 `%LOCALAPPDATA%\NihongoCoachController`에 둔다.
- Codex에는 `powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File <고정된 제어 스크립트> <허용된 하위 명령>`의 정확한 prefix만 허용한다. PowerShell의 `-Command`, cmd, shutdown 전체를 허용하지 않는다.
- `cleanup`은 항상 승인 대상으로 남긴다.
- 학습 파일이 저장 안정성 시간 동안 변하면 준비 또는 종료를 거부한다.
- 종료 티켓 발급 후 파일이 하나라도 변경되면 종료를 거부한다.
- 저장·검증 실패 시에는 절대 종료하지 않는다.

## 퇴근모드

1. `node system/readiness.mjs check --phase prepare`를 실행한다.
2. 설치된 컨트롤러의 `preflight`를 실행한다.
3. 다음 항목을 연구원님에게 보고한다.
   - 학습 파일 안정성·카드·로그 검증
   - AC 전원과 종료 권한
   - Codex 프로세스
   - 열린 사용자 프로그램
   - 응답 없는 프로그램
   - 임계값 이상의 CPU·디스크 I/O 프로세스
4. 문제가 있으면 잠금하지 않는다.
5. 프로세스를 정리해야 하면 PID·프로그램·사유·정리 방식을 제시하고 승인을 받는다.
6. 승인 후 `cleanup -ProcessId <PID> -CleanupMode graceful`을 우선한다. 실패 후 강제 종료가 필요하면 다시 명시적으로 승인받고 `cleanup -ProcessId <PID> -CleanupMode force`를 사용한다.
7. 두 검사를 다시 실행해 모두 `ready`일 때만 `prepare`를 실행한다.

## 종료명령

1. 현재 학습의 SRS 평가·handoff·progress·학습관리표를 저장한다.
2. 네비게이션 체크포인트를 `--complete`로 닫는다.
3. `node system/readiness.mjs issue-ticket --phase shutdown`을 실행한다.
4. 티켓 발급에 실패하면 종료하지 않고 문제를 보고한다.
5. 설치된 컨트롤러의 `shutdown -Ticket <경로>`를 실행한다.
6. 컨트롤러는 티켓 만료·프로젝트 경로·모든 파일 SHA-256을 재검증하고 Windows 상태를 다시 검사한다.
7. 성공하면 기본 120초 뒤 실제 종료를 예약한다.
8. 대기 중 `종료취소`는 컨트롤러의 `abort`를 실행한다.

## 승인 동작

- `preflight`, `prepare`, `status`, `shutdown`, `abort`, `release`는 설치 시 생성한 정확한 prefix rule로 반복 승인을 없앤다.
- `cleanup`은 예외 상황에서만 필요하며 매번 정확한 대상에 대해 승인을 요청한다.
- 전역 `approval_policy=never`, `danger-full-access`, PowerShell 전체 허용은 설정하지 않는다.
- 설치와 규칙 등록은 최초 1회만 수행하며 Codex를 다시 시작해야 한다.

## 알려진 한계

- 일반 Windows API는 모든 프로그램의 ‘저장 완료’를 보편적으로 증명할 수 없다. 대신 열린 창, 응답 상태, CPU·I/O 표본, 중요 파일 해시 안정성을 함께 검사한다.
- 사용자 프로그램을 정상 종료해도 자체 동기화가 남을 수 있으므로 임계값 이상의 I/O가 계속되면 준비를 보류한다.
- 최종 종료는 실제 종료 보장을 위해 `/f`를 사용한다. 연구원님이 퇴근모드 전에 다른 작업을 저장·종료한다는 전제이며, 검증 실패 시에는 실행하지 않는다.
- 잠금 상태에서 Remote가 유지되는지는 최초 5분 잠금 시험으로 반드시 검증한다.

## 테스트 단계

실제 테스트는 별도 승인 후 다음 순서로 진행한다.

1. 컨트롤러 설치·Codex 재시작
2. `version`, `status`, `preflight` 무동작 검사
3. 승인 규칙 확인
4. 절전 방지 가드만 시험 후 해제
5. 5분 잠금·모니터 끄기와 모바일 Remote 왕복 시험
6. 10분 종료 예약 후 즉시 `종료취소` 시험
7. 최종적으로 실제 종료 시험
