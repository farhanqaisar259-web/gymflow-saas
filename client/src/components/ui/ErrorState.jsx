import Button from "./Button.jsx";

function ErrorState({ message, onRetry }) {
  return <div className="state state--error"><h3>Something went wrong</h3><p>{message}</p>{onRetry && <Button variant="secondary" onClick={onRetry}>Try again</Button>}</div>;
}

export default ErrorState;
