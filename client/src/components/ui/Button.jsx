function Button({ variant = "primary", size = "default", className = "", ...props }) {
  return <button className={`button button--${variant} button--${size} ${className}`.trim()} {...props} />;
}

export default Button;
