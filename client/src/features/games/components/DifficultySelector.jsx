function DifficultySelector({ options, value, onChange, disabled = false }) {
  return (
    <fieldset className="difficulty-selector" disabled={disabled}>
      <legend>Difficulty</legend>
      <div className="difficulty-selector__options">
        {options.map((option) => (
          <label className={value === option.value ? "difficulty-selector__option difficulty-selector__option--selected" : "difficulty-selector__option"} key={option.value}>
            <input
              checked={value === option.value}
              name="game-difficulty"
              onChange={() => onChange(option.value)}
              type="radio"
              value={option.value}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export default DifficultySelector;

