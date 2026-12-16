from tells_pipeline.load import infer_best_of


def g(n, w):
    return {"game_number": n, "winner_team_id": w}


def test_infer_best_of():
    assert infer_best_of([g(1, "a")]) == 1
    assert infer_best_of([g(1, "a"), g(2, "a")]) == 3
    assert infer_best_of([g(1, "a"), g(2, "b"), g(3, "a")]) == 3
    assert infer_best_of([g(1, "a"), g(2, "a"), g(3, "a")]) == 5
    assert infer_best_of([g(1, "a"), g(2, "b"), g(3, "a"), g(4, "a")]) == 5
    # incomplete feed: 4 games played but winners missing -> at least 5
    assert infer_best_of([g(1, None), g(2, None), g(3, None), g(4, None)]) == 5
