package hub

import (
	"testing"
)

func TestIsOnlineAfterAdd(t *testing.T) {
	g := NewGlobal()

	if g.IsOnline("user_1") {
		t.Error("user_1 should not be online before Add")
	}

	c := &Conn{}
	g.Add(c, "user_1")

	if !g.IsOnline("user_1") {
		t.Error("user_1 should be online after Add")
	}
}

func TestIsOnlineAfterRemove(t *testing.T) {
	g := NewGlobal()

	c := &Conn{}
	g.Add(c, "user_1")
	g.Remove(c)

	if g.IsOnline("user_1") {
		t.Error("user_1 should not be online after Remove")
	}
}

func TestMultiConnectionPerUser(t *testing.T) {
	g := NewGlobal()

	c1 := &Conn{}
	c2 := &Conn{}
	g.Add(c1, "user_1")
	g.Add(c2, "user_1")

	if !g.IsOnline("user_1") {
		t.Error("user_1 should be online with 2 connections")
	}

	g.Remove(c1)
	if !g.IsOnline("user_1") {
		t.Error("user_1 should still be online with 1 connection")
	}

	g.Remove(c2)
	if g.IsOnline("user_1") {
		t.Error("user_1 should not be online after removing all connections")
	}
}
