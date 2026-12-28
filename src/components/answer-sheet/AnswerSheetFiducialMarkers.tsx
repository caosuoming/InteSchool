/** 打印定位标记。二维码首页使用 L 形角标，普通页使用四角实心黑块。 */
export function AnswerSheetFiducialMarkers({ hasQrCode }: { hasQrCode: boolean }) {
  return (
    <div className="answer-sheet-fiducials" aria-hidden="true" data-fiducial-variant={hasQrCode ? "qr" : "plain"}>
      {(["top-left", "top-right", "bottom-left", "bottom-right"] as const).map((corner) => (
        <span
          key={corner}
          className={hasQrCode ? "answer-sheet-fiducial-corner" : "answer-sheet-fiducial-block"}
          data-answer-sheet-fiducial={corner}
          data-corner={corner}
        />
      ))}
    </div>
  );
}

export function AnswerSheetOptionFiducial() {
  return <span className="answer-sheet-option-fiducial" data-answer-sheet-option-fiducial aria-hidden="true" />;
}
